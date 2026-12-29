import { fileURLToPath } from 'node:url';
import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Db } from '../db/pool.js';
import { AppError, conflict, notFound } from '../errors.js';
import type { Payment, PaymentService } from '../payments/service.js';
import {
  findByIdempotencyKey,
  findOrder,
  findOrderFile,
  insertOrder,
  listOrders,
  type Order,
} from './repository.js';

const FILES_DIR = fileURLToPath(new URL('../../files/', import.meta.url));

const createBody = z.object({
  productSlug: z.string().min(1).max(100),
  customer: z.object({
    name: z.string().trim().min(3).max(120),
    email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  }),
});

const listQuery = z.object({
  status: z.enum(['pending', 'paid', 'cancelled']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

const simulationBody = z.object({ outcome: z.enum(['approve', 'decline', 'expire']) });

const orderView = ({ productId: _, ...order }: Order) => order;

const paymentView = (payment: Payment | null) =>
  payment && {
    id: payment.id,
    status: payment.status,
    amountCents: payment.amountCents,
    pixCode: payment.status === 'pending' ? payment.pixCode : null,
    expiresAt: payment.expiresAt,
    createdAt: payment.createdAt,
  };

export function orderRoutes(db: Db, payments: PaymentService, simulationEnabled: boolean) {
  const router = Router();

  async function ownOrder(req: Request): Promise<Order> {
    const id = z.uuid().safeParse(req.params.id);
    const order = id.success ? await findOrder(db, req.buyerHash, id.data) : null;
    if (!order) throw notFound('Pedido não encontrado.');
    return order;
  }

  router.post('/', async (req, res) => {
    const key = z.uuid().safeParse(req.get('idempotency-key'));
    if (!key.success) {
      throw new AppError(400, 'idempotency_key_required', 'Envie um UUID no cabeçalho Idempotency-Key.');
    }
    const { productSlug, customer } = createBody.parse(req.body);
    const created = await insertOrder(db, {
      buyerHash: req.buyerHash,
      idempotencyKey: key.data,
      productSlug,
      customerName: customer.name,
      customerEmail: customer.email,
    });
    if (created) {
      res.status(201).location(`/api/orders/${created.id}`).json({ order: orderView(created) });
      return;
    }

    const existing = await findByIdempotencyKey(db, req.buyerHash, key.data);
    if (!existing) throw notFound('Produto não encontrado.');
    const { productSlug: usedSlug, ...order } = existing;
    const sameRequest =
      usedSlug === productSlug && order.customerName === customer.name && order.customerEmail === customer.email;
    if (!sameRequest) throw conflict('idempotency_key_reused', 'Esta chave já foi usada com outros dados.');
    res.json({ order: orderView(order) });
  });

  router.get('/', async (req, res) => {
    const query = listQuery.parse(req.query);
    const { orders, total } = await listOrders(db, req.buyerHash, query);
    res.json({ orders: orders.map(orderView), page: query.page, pageSize: query.pageSize, total });
  });

  router.get('/:id', async (req, res) => {
    const { id } = await ownOrder(req);
    await payments.sync(id);
    const [order, payment] = await Promise.all([ownOrder(req), payments.latest(id)]);
    res.json({ order: orderView(order), payment: paymentView(payment), simulationEnabled });
  });

  router.post('/:id/payments', async (req, res) => {
    const order = await ownOrder(req);
    const { payment, created } = await payments.start(order.id);
    res.status(created ? 201 : 200).json({ payment: paymentView(payment) });
  });

  router.post('/:id/cancel', async (req, res) => {
    const order = await ownOrder(req);
    await payments.cancelOrder(order.id);
    res.json({ order: orderView(await ownOrder(req)) });
  });

  if (simulationEnabled) {
    router.post('/:id/simulation', async (req, res) => {
      const order = await ownOrder(req);
      const { outcome } = simulationBody.parse(req.body);
      res.json({ payment: paymentView(await payments.simulate(order.id, outcome)) });
    });
  }

  router.get('/:id/download', async (req, res) => {
    const order = await ownOrder(req);
    const file = await findOrderFile(db, order.id);
    if (!file) throw new AppError(403, 'order_not_paid', 'O arquivo é liberado depois do pagamento.');
    res.download(file, file, { root: FILES_DIR });
  });

  return router;
}
