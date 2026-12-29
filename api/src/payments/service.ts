import type { Logger } from 'pino';
import { withTransaction, type Db, type Queryable } from '../db/pool.js';
import { AppError, conflict, notFound } from '../errors.js';
import { GatewayError, type GatewayAction, type GatewayCharge, type PaymentGateway } from './gateway.js';
import { canTransition, type PaymentStatus } from './state.js';

export interface Payment {
  id: string;
  orderId: string;
  gatewayPaymentId: string | null;
  status: PaymentStatus;
  amountCents: number;
  pixCode: string | null;
  expiresAt: Date | null;
  createdAt: Date;
}

type Source = 'checkout' | 'buyer' | 'simulation' | 'gateway_query' | 'expiration' | 'recovery';

const COLUMNS = `id, order_id AS "orderId", gateway_payment_id AS "gatewayPaymentId", status,
  amount_cents AS "amountCents", pix_code AS "pixCode", expires_at AS "expiresAt", created_at AS "createdAt"`;

interface Options {
  pixTtlMinutes: number;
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

  async latest(orderId: string, db: Queryable = this.db): Promise<Payment | null> {
    const { rows } = await db.query<Payment>(
      `SELECT ${COLUMNS} FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [orderId],
    );
    return rows[0] ?? null;
  }

  /** Opens a Pix charge, or returns the one already open for this order. */
  async start(orderId: string): Promise<{ payment: Payment; created: boolean }> {
    await this.sync(orderId);

    const reserved = await withTransaction(this.db, async (tx) => {
      const { rows } = await tx.query<{ status: string; amount_cents: number; product_name: string }>(
        'SELECT status, amount_cents, product_name FROM orders WHERE id = $1 FOR UPDATE',
        [orderId],
      );
      const order = rows[0];
      if (!order) throw notFound('Pedido não encontrado.');
      if (order.status !== 'pending') throw conflict('order_closed', 'Este pedido já foi encerrado.');

      const current = await this.latest(orderId, tx);
      if (current?.status === 'pending') return { payment: current, created: false as const };
      if (current?.status === 'creating') {
        throw conflict('payment_in_progress', 'O Pix deste pedido já está sendo gerado.');
      }
      const inserted = await tx.query<Payment>(
        `INSERT INTO payments (order_id, amount_cents) VALUES ($1, $2) RETURNING ${COLUMNS}`,
        [orderId, order.amount_cents],
      );
      return { payment: inserted.rows[0]!, created: true as const, description: order.product_name };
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

  /** Asks the gateway about an open payment and expires it when its time is over. */
  async sync(orderId: string): Promise<void> {
    const { rows } = await this.db.query<Payment & { overdue: boolean }>(
      `UPDATE payments SET checked_at = now()
       WHERE order_id = $1 AND status = 'pending'
         AND (checked_at IS NULL OR checked_at <= now() - make_interval(secs => $2))
       RETURNING ${COLUMNS}, expires_at <= now() AS overdue`,
      [orderId, this.options.queryIntervalSeconds],
    );
    const payment = rows[0];
    if (!payment?.gatewayPaymentId) return;
    try {
      const remote = await this.gateway.getStatus(payment.gatewayPaymentId);
      if (remote !== 'pending') {
        await this.settle(payment.id, remote, 'gateway_query');
      } else if (payment.overdue) {
        await this.settle(payment.id, await this.gateway.act(payment.gatewayPaymentId, 'expire'), 'expiration');
      }
    } catch (error) {
      if (!(error instanceof GatewayError)) throw error;
      // Keep the last known state; the next query tries again.
      this.log.warn({ err: error, paymentId: payment.id }, 'payment sync failed');
    }
  }

  /** Staging only: the simulated Pix cannot be paid, so the outcome is requested from the gateway. */
  async simulate(orderId: string, action: Exclude<GatewayAction, 'cancel'>): Promise<Payment> {
    const payment = await this.latest(orderId);
    if (payment?.status !== 'pending') throw conflict('no_open_payment', 'Não há Pix em aberto neste pedido.');
    return this.settle(payment.id, await this.act(payment, action), 'simulation');
  }

  async cancelOrder(orderId: string): Promise<void> {
    const payment = await this.latest(orderId);
    if (payment?.status === 'pending') {
      await this.settle(payment.id, await this.act(payment, 'cancel'), 'buyer');
    }
    await withTransaction(this.db, async (tx) => {
      const { rows } = await tx.query<{ status: string }>('SELECT status FROM orders WHERE id = $1 FOR UPDATE', [
        orderId,
      ]);
      if (rows[0]?.status !== 'pending') throw conflict('order_closed', 'Este pedido já foi encerrado.');
      const current = await this.latest(orderId, tx);
      if (current?.status === 'creating' || current?.status === 'pending') {
        throw conflict('payment_in_progress', 'Há um Pix em aberto. Tente cancelar novamente.');
      }
      await tx.query("UPDATE orders SET status = 'cancelled', updated_at = now() WHERE id = $1", [orderId]);
    });
  }

  /** Periodic job: expires overdue charges and releases the ones interrupted by a crash. */
  async sweep(): Promise<void> {
    const stuck = await this.db.query<{ id: string }>(
      "SELECT id FROM payments WHERE status = 'creating' AND created_at < now() - interval '1 minute'",
    );
    for (const { id } of stuck.rows) await this.settle(id, 'failed', 'recovery');

    const overdue = await this.db.query<{ order_id: string }>(
      "SELECT order_id FROM payments WHERE status = 'pending' AND expires_at <= now() ORDER BY expires_at LIMIT 20",
    );
    for (const { order_id } of overdue.rows) await this.sync(order_id);
  }

  /**
   * The only place that changes a payment. Repeated results are no-ops and invalid ones are
   * recorded but not applied, so a late "approved" cannot revive a cancelled charge.
   */
  private settle(paymentId: string, to: PaymentStatus, source: Source, charge?: GatewayCharge): Promise<Payment> {
    return withTransaction(this.db, async (tx) => {
      // Lock order first, then payment, like start() and cancelOrder() do.
      await tx.query('SELECT 1 FROM orders WHERE id = (SELECT order_id FROM payments WHERE id = $1) FOR UPDATE', [
        paymentId,
      ]);
      const found = await tx.query<Payment>(`SELECT ${COLUMNS} FROM payments WHERE id = $1 FOR UPDATE`, [paymentId]);
      const payment = found.rows[0]!;
      if (payment.status === to) return payment;

      const applied = canTransition(payment.status, to);
      await tx.query(
        'INSERT INTO payment_events (payment_id, from_status, to_status, source, applied) VALUES ($1, $2, $3, $4, $5)',
        [paymentId, payment.status, to, source, applied],
      );
      const context = { paymentId, orderId: payment.orderId, from: payment.status, to, source };
      if (!applied) {
        this.log.warn(context, 'payment transition rejected');
        return payment;
      }

      const { rows } = await tx.query<Payment>(
        `UPDATE payments SET
           status = $2,
           gateway_payment_id = COALESCE($3, gateway_payment_id),
           pix_code = COALESCE($4, pix_code),
           expires_at = CASE WHEN $3::text IS NULL THEN expires_at ELSE now() + make_interval(secs => $5) END,
           updated_at = now()
         WHERE id = $1 RETURNING ${COLUMNS}`,
        [paymentId, to, charge?.id ?? null, charge?.pixCode ?? null, this.options.pixTtlMinutes * 60],
      );
      if (to === 'approved') {
        await tx.query("UPDATE orders SET status = 'paid', updated_at = now() WHERE id = $1", [payment.orderId]);
      }
      this.log.info(context, 'payment updated');
      return rows[0]!;
    });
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
