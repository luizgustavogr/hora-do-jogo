import { Router, type Request } from 'express';
import { z } from 'zod';
import { findCourt, listSlots } from '../courts/repository.js';
import type { Db } from '../db/pool.js';
import { AppError, conflict, notFound } from '../errors.js';
import type { Payment, PaymentService } from '../payments/service.js';
import { toCalendarEvent } from './calendar.js';
import { findBooking, findByIdempotencyKey, insertBooking, listBookings, type Booking } from './repository.js';

const createBody = z.object({
  courtSlug: z.string().min(1).max(100),
  date: z.iso.date(),
  hour: z.number().int().min(0).max(23),
  customer: z.object({
    name: z.string().trim().min(3).max(120),
    email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  }),
});

const listQuery = z.object({
  status: z.enum(['pending', 'paid', 'cancelled', 'expired']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

const simulationBody = z.object({ outcome: z.enum(['approve', 'decline', 'expire']) });

const bookingView = ({ courtId: _courtId, ...booking }: Booking) => booking;

const paymentView = (payment: Payment | null) =>
  payment && {
    id: payment.id,
    status: payment.status,
    amountCents: payment.amountCents,
    pixCode: payment.status === 'pending' ? payment.pixCode : null,
    createdAt: payment.createdAt,
  };

interface Options {
  simulationEnabled: boolean;
  holdMinutes: number;
}

export function bookingRoutes(db: Db, payments: PaymentService, { simulationEnabled, holdMinutes }: Options) {
  const router = Router();

  async function ownBooking(req: Request): Promise<Booking> {
    const id = z.uuid().safeParse(req.params.id);
    const booking = id.success ? await findBooking(db, req.buyerHash, id.data) : null;
    if (!booking) throw notFound('Reserva não encontrada.');
    return booking;
  }

  router.post('/', async (req, res) => {
    const key = z.uuid().safeParse(req.get('idempotency-key'));
    if (!key.success) {
      throw new AppError(400, 'idempotency_key_required', 'Envie um UUID no cabeçalho Idempotency-Key.');
    }
    const { courtSlug, date, hour, customer } = createBody.parse(req.body);
    const court = await findCourt(db, courtSlug);
    if (!court) throw notFound('Quadra não encontrada.');

    /** The booking already made with this key, if the request is really the same. */
    async function previousBooking(): Promise<Booking | null> {
      const found = await findByIdempotencyKey(db, req.buyerHash, key.data!, { courtId: court!.id, date, hour });
      if (!found) return null;
      const { sameSlot, ...booking } = found;
      if (!sameSlot || booking.customerName !== customer.name || booking.customerEmail !== customer.email) {
        throw conflict('idempotency_key_reused', 'Esta chave já foi usada com outros dados.');
      }
      return booking;
    }

    // Before the slot check, because a repeated request finds the slot taken by itself.
    let previous = await previousBooking();
    if (!previous) {
      const slot = (await listSlots(db, court.id, date)).find((s) => s.hour === hour);
      if (!slot || slot.status === 'past') {
        throw new AppError(422, 'slot_unavailable', 'Esse horário não está disponível para reserva.');
      }
      const booking = await insertBooking(db, {
        buyerHash: req.buyerHash,
        idempotencyKey: key.data,
        court,
        date,
        hour,
        customerName: customer.name,
        customerEmail: customer.email,
        holdMinutes,
      });
      if (booking) {
        res.status(201).location(`/api/bookings/${booking.id}`).json({ booking: bookingView(booking) });
        return;
      }
      previous = await previousBooking();
      if (!previous) throw conflict('slot_taken', 'Alguém acabou de reservar esse horário. Escolha outro.');
    }
    res.json({ booking: bookingView(previous) });
  });

  router.get('/', async (req, res) => {
    const query = listQuery.parse(req.query);
    const { bookings, total } = await listBookings(db, req.buyerHash, query);
    res.json({ bookings: bookings.map(bookingView), page: query.page, pageSize: query.pageSize, total });
  });

  router.get('/:id', async (req, res) => {
    const { id } = await ownBooking(req);
    await payments.sync(id);
    const [booking, payment] = await Promise.all([ownBooking(req), payments.latest(id)]);
    res.json({ booking: bookingView(booking), payment: paymentView(payment), simulationEnabled });
  });

  router.post('/:id/payments', async (req, res) => {
    const booking = await ownBooking(req);
    const { payment, created } = await payments.start(booking.id);
    res.status(created ? 201 : 200).json({ payment: paymentView(payment) });
  });

  router.post('/:id/cancel', async (req, res) => {
    const booking = await ownBooking(req);
    await payments.cancelBooking(booking.id);
    res.json({ booking: bookingView(await ownBooking(req)) });
  });

  if (simulationEnabled) {
    router.post('/:id/simulation', async (req, res) => {
      const booking = await ownBooking(req);
      const { outcome } = simulationBody.parse(req.body);
      res.json({ payment: paymentView(await payments.simulate(booking.id, outcome)) });
    });
  }

  router.get('/:id/calendar', async (req, res) => {
    const booking = await ownBooking(req);
    if (booking.status !== 'paid') {
      throw new AppError(403, 'booking_not_paid', 'O convite é liberado depois do pagamento.');
    }
    res.attachment('reserva.ics').type('text/calendar').send(toCalendarEvent(booking));
  });

  return router;
}
