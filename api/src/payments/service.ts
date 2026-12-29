import type { PoolClient } from 'pg';
import type { Logger } from 'pino';
import { withTransaction, type Db, type Queryable } from '../db/pool.js';
import { AppError, conflict, notFound } from '../errors.js';
import { GatewayError, type GatewayAction, type GatewayCharge, type PaymentGateway } from './gateway.js';
import { canTransition, type PaymentStatus } from './state.js';

export interface Payment {
  id: string;
  bookingId: string;
  gatewayPaymentId: string | null;
  status: PaymentStatus;
  amountCents: number;
  pixCode: string | null;
  createdAt: Date;
}

interface LockedBooking {
  status: string;
  amountCents: number;
  courtName: string;
  overdue: boolean;
}

type Source = 'checkout' | 'buyer' | 'simulation' | 'gateway_query' | 'expiration' | 'recovery';

const COLUMNS = `id, booking_id AS "bookingId", gateway_payment_id AS "gatewayPaymentId", status,
  amount_cents AS "amountCents", pix_code AS "pixCode", created_at AS "createdAt"`;

const isOpen = (payment: Payment | null) => payment?.status === 'creating' || payment?.status === 'pending';

interface Options {
  /** Minimum interval between two status queries for the same payment. The gateway allows 120 requests/min. */
  queryIntervalSeconds: number;
}

export class PaymentService {
  constructor(
    private readonly db: Db,
    private readonly gateway: PaymentGateway,
    private readonly log: Logger,
    private readonly options: Options,
  ) {}

  async latest(bookingId: string, db: Queryable = this.db): Promise<Payment | null> {
    const { rows } = await db.query<Payment>(
      `SELECT ${COLUMNS} FROM payments WHERE booking_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [bookingId],
    );
    return rows[0] ?? null;
  }

  /** Opens a Pix charge, or returns the one already open for this booking. */
  async start(bookingId: string): Promise<{ payment: Payment; created: boolean }> {
    await this.sync(bookingId);

    const reserved = await withTransaction(this.db, async (tx) => {
      const booking = await this.lockBooking(tx, bookingId);
      if (booking.status === 'expired' || (booking.status === 'pending' && booking.overdue)) {
        throw conflict('hold_expired', 'O tempo para pagar acabou. Escolha o horário de novo.');
      }
      if (booking.status !== 'pending') throw conflict('booking_closed', 'Esta reserva já foi encerrada.');

      const current = await this.latest(bookingId, tx);
      if (current?.status === 'pending') return { payment: current, created: false as const };
      if (current?.status === 'creating') {
        throw conflict('payment_in_progress', 'O Pix desta reserva já está sendo gerado.');
      }
      const inserted = await tx.query<Payment>(
        `INSERT INTO payments (booking_id, amount_cents) VALUES ($1, $2) RETURNING ${COLUMNS}`,
        [bookingId, booking.amountCents],
      );
      return { payment: inserted.rows[0]!, created: true as const, description: booking.courtName };
    });
    if (!reserved.created) return reserved;

    // The gateway call stays outside the transaction so a slow response does not hold database locks.
    let charge: GatewayCharge;
    try {
      charge = await this.gateway.createPix({
        reference: reserved.payment.id,
        amountCents: reserved.payment.amountCents,
        description: reserved.description,
      });
    } catch (error) {
      await this.settle(reserved.payment.id, 'failed', 'checkout');
      throw this.unavailable(error);
    }
    const payment = await this.settle(reserved.payment.id, 'pending', 'checkout', charge);
    if (payment.status !== 'pending') throw this.unavailable(new Error('charge was abandoned before the reply'));
    return { payment, created: true };
  }

  /** Asks the gateway about an open payment and frees the slot when the hold is over. */
  async sync(bookingId: string): Promise<void> {
    const { rows } = await this.db.query<Payment & { overdue: boolean }>(
      `UPDATE payments SET checked_at = now()
       WHERE booking_id = $1 AND status = 'pending'
         AND (checked_at IS NULL OR checked_at <= now() - make_interval(secs => $2))
       RETURNING ${COLUMNS}, (SELECT hold_until <= now() FROM bookings b WHERE b.id = booking_id) AS overdue`,
      [bookingId, this.options.queryIntervalSeconds],
    );
    const payment = rows[0];
    if (payment?.gatewayPaymentId) {
      try {
        const remote = await this.gateway.getStatus(payment.gatewayPaymentId);
        if (remote !== 'pending') {
          await this.settle(payment.id, remote, 'gateway_query');
        } else if (payment.overdue) {
          // The slot is only freed after the gateway confirms that this Pix can no longer be paid.
          await this.settle(payment.id, await this.gateway.act(payment.gatewayPaymentId, 'expire'), 'expiration');
        }
      } catch (error) {
        if (!(error instanceof GatewayError)) throw error;
        // Keep the last known state; the next query tries again.
        this.log.warn({ err: error, paymentId: payment.id }, 'payment sync failed');
      }
    }
    await this.expireUnpaidHold(bookingId);
  }

  /** Staging only: the simulated Pix cannot be paid, so the outcome is requested from the gateway. */
  async simulate(bookingId: string, action: Exclude<GatewayAction, 'cancel'>): Promise<Payment> {
    const payment = await this.latest(bookingId);
    if (payment?.status !== 'pending') throw conflict('no_open_payment', 'Não há Pix em aberto nesta reserva.');
    return this.settle(payment.id, await this.act(payment, action), 'simulation');
  }

  async cancelBooking(bookingId: string): Promise<void> {
    const payment = await this.latest(bookingId);
    if (payment?.status === 'pending') {
      await this.settle(payment.id, await this.act(payment, 'cancel'), 'buyer');
    }
    await withTransaction(this.db, async (tx) => {
      const booking = await this.lockBooking(tx, bookingId);
      if (booking.status !== 'pending') throw conflict('booking_closed', 'Esta reserva já foi encerrada.');
      if (isOpen(await this.latest(bookingId, tx))) {
        throw conflict('payment_in_progress', 'Há um Pix em aberto. Tente cancelar novamente.');
      }
      await this.closeBooking(tx, bookingId, 'cancelled');
    });
  }

  /** Periodic job: frees slots whose hold is over and charges interrupted by a crash. */
  async sweep(): Promise<void> {
    const stuck = await this.db.query<{ id: string }>(
      "SELECT id FROM payments WHERE status = 'creating' AND created_at < now() - interval '1 minute'",
    );
    for (const { id } of stuck.rows) await this.settle(id, 'failed', 'recovery');

    const overdue = await this.db.query<{ id: string }>(
      "SELECT id FROM bookings WHERE status = 'pending' AND hold_until <= now() ORDER BY hold_until LIMIT 20",
    );
    for (const { id } of overdue.rows) await this.sync(id);
  }

  /**
   * The only place that changes a payment. Repeated results are no-ops and invalid ones are
   * recorded but not applied, so a late "approved" cannot revive a cancelled charge.
   */
  private settle(paymentId: string, to: PaymentStatus, source: Source, charge?: GatewayCharge): Promise<Payment> {
    return withTransaction(this.db, async (tx) => {
      // Lock booking first, then payment, like every other method here.
      await tx.query(
        'SELECT 1 FROM bookings WHERE id = (SELECT booking_id FROM payments WHERE id = $1) FOR UPDATE',
        [paymentId],
      );
      const found = await tx.query<Payment>(`SELECT ${COLUMNS} FROM payments WHERE id = $1 FOR UPDATE`, [paymentId]);
      const payment = found.rows[0]!;
      if (payment.status === to) return payment;

      const applied = canTransition(payment.status, to);
      await tx.query(
        'INSERT INTO payment_events (payment_id, from_status, to_status, source, applied) VALUES ($1, $2, $3, $4, $5)',
        [paymentId, payment.status, to, source, applied],
      );
      const context = { paymentId, bookingId: payment.bookingId, from: payment.status, to, source };
      if (!applied) {
        this.log.warn(context, 'payment transition rejected');
        return payment;
      }

      const { rows } = await tx.query<Payment>(
        `UPDATE payments SET
           status = $2,
           gateway_payment_id = COALESCE($3, gateway_payment_id),
           pix_code = COALESCE($4, pix_code),
           updated_at = now()
         WHERE id = $1 RETURNING ${COLUMNS}`,
        [paymentId, to, charge?.id ?? null, charge?.pixCode ?? null],
      );
      if (to === 'approved') await this.closeBooking(tx, payment.bookingId, 'paid');
      if (to === 'expired') await this.closeBooking(tx, payment.bookingId, 'expired');
      this.log.info(context, 'payment updated');
      return rows[0]!;
    });
  }

  /** Covers bookings whose Pix was declined, failed or never created. */
  private async expireUnpaidHold(bookingId: string): Promise<void> {
    await withTransaction(this.db, async (tx) => {
      const booking = await this.lockBooking(tx, bookingId);
      if (booking.status !== 'pending' || !booking.overdue) return;
      if (isOpen(await this.latest(bookingId, tx))) return;
      await this.closeBooking(tx, bookingId, 'expired');
    });
  }

  private async lockBooking(tx: PoolClient, id: string): Promise<LockedBooking> {
    const { rows } = await tx.query<LockedBooking>(
      `SELECT status, amount_cents AS "amountCents", court_name AS "courtName", hold_until <= now() AS overdue
       FROM bookings WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!rows[0]) throw notFound('Reserva não encontrada.');
    return rows[0];
  }

  private async closeBooking(tx: PoolClient, id: string, status: 'paid' | 'cancelled' | 'expired') {
    await tx.query("UPDATE bookings SET status = $2, updated_at = now() WHERE id = $1 AND status = 'pending'", [
      id,
      status,
    ]);
  }

  private async act(payment: Payment, action: GatewayAction) {
    try {
      return await this.gateway.act(payment.gatewayPaymentId!, action);
    } catch (error) {
      throw this.unavailable(error);
    }
  }

  private unavailable(error: unknown): AppError {
    this.log.error({ err: error }, 'gateway request failed');
    return new AppError(502, 'gateway_unavailable', 'O serviço de pagamento não respondeu. Tente novamente.');
  }
}
