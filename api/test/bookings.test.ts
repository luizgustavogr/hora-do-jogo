import { randomUUID } from 'node:crypto';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { PaymentService } from '../src/payments/service.js';
import { FakeGateway, TEST_DATABASE_URL } from './helpers.js';

const db = createPool(TEST_DATABASE_URL);
const log = pino({ level: 'silent' });
const customer = { name: 'Ana Souza', email: 'ana@example.com' };

const localDate = (daysFromNow: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(Date.now() + daysFromNow * 86_400_000);
const tomorrow = localDate(1);
const at = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
const slotAt = (hour: number) => ({
  courtSlug: 'society-coberta',
  date: tomorrow,
  time: at(hour),
  duration: 60,
  customer,
});

let gateway: FakeGateway;
let payments: PaymentService;
let app: ReturnType<typeof createApp>;
let buyer: ReturnType<typeof request.agent>;

beforeEach(async () => {
  await db.query('TRUNCATE bookings CASCADE');
  gateway = new FakeGateway();
  payments = new PaymentService(db, gateway, log, { queryIntervalSeconds: 0 });
  app = createApp({ db, payments, log, simulationEnabled: true, holdMinutes: 15, writesPerMinute: 1000 });
  buyer = request.agent(app);
});

afterAll(() => db.end());

const book = (body: object, key: string = randomUUID(), agent = buyer) =>
  agent.post('/api/bookings').set('Idempotency-Key', key).send(body);

async function newBooking(hour = 19): Promise<string> {
  const res = await book(slotAt(hour));
  expect(res.status).toBe(201);
  return res.body.booking.id;
}

async function bookingWithPix(hour = 19): Promise<string> {
  const id = await newBooking(hour);
  await buyer.post(`/api/bookings/${id}/payments`).expect(201);
  return id;
}

const simulate = (id: string, outcome: string) => buyer.post(`/api/bookings/${id}/simulation`).send({ outcome });
const read = async (id: string) => (await buyer.get(`/api/bookings/${id}`).expect(200)).body;
const endHold = (id: string) =>
  db.query("UPDATE bookings SET hold_until = now() - interval '1 second' WHERE id = $1", [id]);
const slotStatus = async (hour: number) => {
  const { body } = await buyer.get('/api/courts/society-coberta/slots').query({ date: tomorrow }).expect(200);
  return body.slots.find((slot: { time: string }) => slot.time === at(hour)).status;
};

it('goes from a free slot to a confirmed booking', async () => {
  expect(await slotStatus(19)).toBe('free');
  const id = await bookingWithPix(19);
  expect(gateway.created[0]).toMatchObject({ amountCents: 22000 });
  expect(await slotStatus(19)).toBe('taken');

  await simulate(id, 'approve').expect(200);

  const { booking, payment } = await read(id);
  expect([booking.status, payment.status, payment.pixCode]).toEqual(['paid', 'approved', null]);
  expect(booking.courtAddress).toBe('Rua do Apito, 120, Jardim da Várzea, São Paulo');
  // 19h in São Paulo is 22h UTC.
  expect([booking.startsAt, booking.endsAt]).toEqual([`${tomorrow}T22:00:00.000Z`, `${tomorrow}T23:00:00.000Z`]);
});

it('gives the slot to only one of several simultaneous buyers', async () => {
  const replies = await Promise.all(
    Array.from({ length: 8 }, () => book(slotAt(20), randomUUID(), request.agent(app))),
  );
  const codes = replies.map((r) => r.status).sort();
  expect(codes).toEqual([201, 409, 409, 409, 409, 409, 409, 409]);
  expect(replies.find((r) => r.status === 409)!.body.error.code).toBe('slot_taken');
});

it('charges by the length of the booking', async () => {
  const long = await book({ ...slotAt(8), duration: 90 }).expect(201);
  expect(long.body.booking.amountCents).toBe(33000);
  const longer = await book({ ...slotAt(12), duration: 120 }).expect(201);
  expect(longer.body.booking.amountCents).toBe(44000);
});

it('refuses overlapping bookings and accepts back-to-back ones', async () => {
  await book({ ...slotAt(19), duration: 90 }).expect(201); // 19h to 20h30
  await book(slotAt(20)).expect(409);
  await book({ ...slotAt(18), duration: 90 }).expect(409);
  await book(slotAt(18)).expect(201);
  await book({ ...slotAt(20), time: '20:30' }).expect(201);
});

it('offers only the starts where the chosen length fits', async () => {
  await book(slotAt(19)).expect(201);
  const slots = async (duration: number) =>
    (await buyer.get('/api/courts/society-coberta/slots').query({ date: tomorrow, duration }).expect(200)).body.slots;
  const status = (list: { time: string; status: string }[], time: string) => list.find((s) => s.time === time)?.status;

  const short = await slots(60);
  expect([status(short, '18:00'), status(short, '18:30'), status(short, '20:00')]).toEqual(['free', 'taken', 'free']);
  const long = await slots(120);
  expect([status(long, '17:00'), status(long, '17:30'), status(long, '20:00')]).toEqual(['free', 'taken', 'free']);
  expect([short.at(-1).time, long.at(-1).time]).toEqual(['22:00', '21:00']);
});

it.each([{ duration: 30 }, { duration: 150 }, { time: '19:15' }])('refuses %o', async (change) => {
  await book({ ...slotAt(10), ...change }).expect(422);
});

it('gives overlapping times to only one of several simultaneous buyers', async () => {
  const starts = ['19:00', '19:30', '20:00', '20:30'];
  const replies = await Promise.all(
    starts.map((time) => book({ ...slotAt(19), time, duration: 120 }, randomUUID(), request.agent(app))),
  );
  expect(replies.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
});

it('allows the same hour on another court', async () => {
  await newBooking(20);
  await book({ ...slotAt(20), courtSlug: 'futsal-ginasio' }).expect(201);
});

it('takes the price from the court, not from the request', async () => {
  const res = await book({ ...slotAt(10), amountCents: 1 });
  expect(res.body.booking.amountCents).toBe(22000);
});

it.each([
  ['a past day', { date: localDate(-1) }],
  ['a day beyond the window', { date: localDate(14) }],
  ['a booking that would end after closing time', { time: '22:00', duration: 90 }],
  ['an hour when the court is closed', { time: '23:00' }],
])('refuses %s', async (_case, change) => {
  const res = await book({ ...slotAt(10), ...change });
  expect([res.status, res.body.error.code]).toEqual([422, 'slot_unavailable']);
});

it('reports invalid fields', async () => {
  const res = await book({ ...slotAt(10), date: '2026-02-31', customer: { name: 'A', email: 'nope' } });
  expect(res.status).toBe(422);
  expect(res.body.error.details.map((d: { field: string }) => d.field)).toEqual([
    'date',
    'customer.name',
    'customer.email',
  ]);
});

it('rejects malformed JSON, unknown courts and missing idempotency keys', async () => {
  await buyer.post('/api/bookings').set('content-type', 'application/json').send('{').expect(400);
  await book({ ...slotAt(10), courtSlug: 'nope' }).expect(404);
  await buyer.post('/api/bookings').send(slotAt(10)).expect(400);
});

it('creates one booking when the same request is sent several times', async () => {
  await buyer.get('/api/bookings'); // gets the cookie first
  const key = randomUUID();
  const replies = await Promise.all([book(slotAt(18), key), book(slotAt(18), key), book(slotAt(18), key)]);
  expect(new Set(replies.map((r) => r.body.booking?.id)).size).toBe(1);
  expect(replies.filter((r) => r.status === 201)).toHaveLength(1);

  await book(slotAt(17), key).expect(409);
  await book({ ...slotAt(18), duration: 90 }, key).expect(409);
});

it('opens a single charge when the buyer clicks twice', async () => {
  const id = await newBooking();
  await Promise.all([buyer.post(`/api/bookings/${id}/payments`), buyer.post(`/api/bookings/${id}/payments`)]);
  await buyer.post(`/api/bookings/${id}/payments`).expect(200);
  expect(gateway.created).toHaveLength(1);
});

it('hides a booking from other buyers', async () => {
  const id = await bookingWithPix();
  const stranger = request.agent(app);
  await stranger.get(`/api/bookings/${id}`).expect(404);
  await stranger.post(`/api/bookings/${id}/cancel`).expect(404);
  await stranger.post(`/api/bookings/${id}/simulation`).send({ outcome: 'approve' }).expect(404);
  expect((await stranger.get('/api/bookings')).body.total).toBe(0);
});

it('keeps the slot after a declined payment so the buyer can try again', async () => {
  const id = await bookingWithPix(19);
  await simulate(id, 'decline').expect(200);
  expect((await read(id)).booking.status).toBe('pending');
  expect(await slotStatus(19)).toBe('taken');

  await buyer.post(`/api/bookings/${id}/payments`).expect(201);
  await simulate(id, 'approve').expect(200);
  expect((await read(id)).booking.status).toBe('paid');
});

it('frees the slot when the buyer cancels, and refuses to pay it later', async () => {
  const id = await bookingWithPix(19);
  await buyer.post(`/api/bookings/${id}/cancel`).expect(200);
  const { booking, payment } = await read(id);
  expect([booking.status, payment.status]).toEqual(['cancelled', 'cancelled']);
  expect(await slotStatus(19)).toBe('free');

  await simulate(id, 'approve').expect(409);
  await buyer.post(`/api/bookings/${id}/payments`).expect(409);
});

it('does not cancel a paid booking', async () => {
  const id = await bookingWithPix();
  await simulate(id, 'approve');
  await buyer.post(`/api/bookings/${id}/cancel`).expect(409);
  expect((await read(id)).booking.status).toBe('paid');
});

it('records but ignores an approval that loses the race against a cancellation', async () => {
  const id = await bookingWithPix();
  const act = gateway.act.bind(gateway);
  gateway.act = async (gatewayId, action) => {
    gateway.act = act;
    await buyer.post(`/api/bookings/${id}/cancel`).expect(200);
    return act(gatewayId, action);
  };
  await simulate(id, 'approve');

  expect((await read(id)).booking.status).toBe('cancelled');
  const { rows } = await db.query('SELECT to_status, applied FROM payment_events ORDER BY id DESC LIMIT 1');
  expect(rows[0]).toEqual({ to_status: 'approved', applied: false });
});

it('picks up an approval reported by the gateway query', async () => {
  const id = await bookingWithPix();
  gateway.remoteStatus = 'approved';
  expect((await read(id)).booking.status).toBe('paid');
});

it('frees the slot when the hold ends, and someone else can take it', async () => {
  const id = await bookingWithPix(21);
  await endHold(id);
  await payments.sweep();
  const { booking, payment } = await read(id);
  expect([booking.status, payment.status]).toEqual(['expired', 'expired']);

  const res = await buyer.post(`/api/bookings/${id}/payments`).expect(409);
  expect(res.body.error.code).toBe('hold_expired');
  await book(slotAt(21), randomUUID(), request.agent(app)).expect(201);
});

it('also frees a slot whose Pix was never created', async () => {
  const id = await newBooking(21);
  await endHold(id);
  await payments.sweep();
  expect(await slotStatus(21)).toBe('free');
});

it('accepts a payment made right before the deadline', async () => {
  const id = await bookingWithPix();
  await endHold(id);
  gateway.remoteStatus = 'approved';
  await payments.sweep();
  expect((await read(id)).booking.status).toBe('paid');
});

it('holds the slot while the gateway cannot confirm the expiration', async () => {
  const id = await bookingWithPix(21);
  await endHold(id);
  gateway.down = true;
  await payments.sweep();
  expect(await slotStatus(21)).toBe('taken');
  gateway.down = false;
  await payments.sweep();
  expect(await slotStatus(21)).toBe('free');
});

it('survives a gateway outage', async () => {
  const id = await newBooking();
  gateway.down = true;
  await buyer.post(`/api/bookings/${id}/payments`).expect(502);
  expect((await read(id)).payment.status).toBe('failed');

  gateway.down = false;
  await buyer.post(`/api/bookings/${id}/payments`).expect(201);
});

it('releases a charge interrupted by a crash', async () => {
  const id = await newBooking();
  await db.query(
    "INSERT INTO payments (booking_id, amount_cents, created_at) VALUES ($1, 22000, now() - interval '5 minutes')",
    [id],
  );
  await buyer.post(`/api/bookings/${id}/payments`).expect(409);
  await payments.sweep();
  await buyer.post(`/api/bookings/${id}/payments`).expect(201);
});

it('paginates and filters the history', async () => {
  const paid = await bookingWithPix(9);
  await simulate(paid, 'approve');
  await newBooking(10);
  await newBooking(11);

  const page = await buyer.get('/api/bookings?page=2&pageSize=2').expect(200);
  expect([page.body.total, page.body.bookings.length]).toEqual([3, 1]);
  const filtered = await buyer.get('/api/bookings?status=paid').expect(200);
  expect(filtered.body.bookings.map((b: { id: string }) => b.id)).toEqual([paid]);
});

it('does not expose the simulation route when it is turned off', async () => {
  const id = await bookingWithPix();
  const closed = createApp({ db, payments, log, simulationEnabled: false, holdMinutes: 15 });
  const res = await request(closed).post(`/api/bookings/${id}/simulation`).send({ outcome: 'approve' }).expect(404);
  expect(res.body.error.message).toBe('Rota não encontrada.');
});

it('limits writes per client', async () => {
  app = createApp({ db, payments, log, simulationEnabled: true, holdMinutes: 15, writesPerMinute: 1 });
  await request(app).post('/api/bookings').expect(400);
  await request(app).post('/api/bookings').expect(429);
});

it('lists and filters the courts', async () => {
  expect((await buyer.get('/api/courts')).body.courts).toHaveLength(8);
  expect((await buyer.get('/api/courts?kind=tenis')).body.courts).toHaveLength(2);
  await buyer.get('/api/courts?kind=x').expect(422);
  await buyer.get('/api/courts/nope').expect(404);
  await buyer.get('/api/courts/futsal-azul').expect(404); // retired
  await buyer.get('/api/courts/campo-grande/slots?date=2020-01-01').expect(422);
});
