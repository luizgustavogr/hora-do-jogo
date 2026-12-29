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

let gateway: FakeGateway;
let payments: PaymentService;
let app: ReturnType<typeof createApp>;
let buyer: ReturnType<typeof request.agent>;

beforeEach(async () => {
  await db.query('TRUNCATE orders CASCADE');
  gateway = new FakeGateway();
  payments = new PaymentService(db, gateway, log, { pixTtlMinutes: 15, queryIntervalSeconds: 0 });
  app = createApp({ db, payments, log, simulationEnabled: true, writesPerMinute: 1000 });
  buyer = request.agent(app);
});

afterAll(() => db.end());

const post = (body: object, key: string = randomUUID(), agent = buyer) =>
  agent.post('/api/orders').set('Idempotency-Key', key).send(body);

async function newOrder(): Promise<string> {
  const res = await post({ productSlug: 'preco-por-hora', customer });
  expect(res.status).toBe(201);
  return res.body.order.id;
}

async function orderWithPix(): Promise<string> {
  const id = await newOrder();
  await buyer.post(`/api/orders/${id}/payments`).expect(201);
  return id;
}

const simulate = (id: string, outcome: string) => buyer.post(`/api/orders/${id}/simulation`).send({ outcome });
const read = async (id: string) => (await buyer.get(`/api/orders/${id}`).expect(200)).body;
const makeOverdue = (id: string) =>
  db.query("UPDATE payments SET expires_at = now() - interval '1 second' WHERE order_id = $1", [id]);

it('goes from order to download', async () => {
  const id = await orderWithPix();
  expect(gateway.created[0]).toMatchObject({ amountCents: 2900 });
  await buyer.get(`/api/orders/${id}/download`).expect(403);

  await simulate(id, 'approve').expect(200);

  const { order, payment } = await read(id);
  expect([order.status, payment.status, payment.pixCode]).toEqual(['paid', 'approved', null]);
  const file = await buyer.get(`/api/orders/${id}/download`).expect(200);
  expect(file.headers['content-disposition']).toContain('preco-por-hora.csv');
});

it('takes the price from the catalog, not from the request', async () => {
  const res = await post({ productSlug: 'preco-por-hora', customer, amountCents: 1 });
  expect(res.body.order.amountCents).toBe(2900);
});

it('reports invalid fields', async () => {
  const res = await post({ productSlug: 'preco-por-hora', customer: { name: 'A', email: 'nope' } });
  expect(res.status).toBe(422);
  expect(res.body.error.details.map((d: { field: string }) => d.field)).toEqual(['customer.name', 'customer.email']);
});

it('rejects malformed JSON, unknown products and missing idempotency keys', async () => {
  await buyer.post('/api/orders').set('content-type', 'application/json').send('{').expect(400);
  await post({ productSlug: 'nope', customer }).expect(404);
  await buyer.post('/api/orders').send({ productSlug: 'preco-por-hora', customer }).expect(400);
});

it('creates one order when the same request is sent several times', async () => {
  await buyer.get('/api/orders'); // gets the cookie first
  const key = randomUUID();
  const body = { productSlug: 'preco-por-hora', customer };
  const replies = await Promise.all([post(body, key), post(body, key), post(body, key)]);
  expect(new Set(replies.map((r) => r.body.order.id)).size).toBe(1);
  expect(replies.filter((r) => r.status === 201)).toHaveLength(1);

  await post({ ...body, productSlug: 'fluxo-de-caixa' }, key).expect(409);
});

it('opens a single charge when the buyer clicks twice', async () => {
  const id = await newOrder();
  await Promise.all([buyer.post(`/api/orders/${id}/payments`), buyer.post(`/api/orders/${id}/payments`)]);
  await buyer.post(`/api/orders/${id}/payments`).expect(200);
  expect(gateway.created).toHaveLength(1);
});

it('hides an order from other buyers', async () => {
  const id = await orderWithPix();
  const stranger = request.agent(app);
  await stranger.get(`/api/orders/${id}`).expect(404);
  await stranger.post(`/api/orders/${id}/cancel`).expect(404);
  await stranger.post(`/api/orders/${id}/simulation`).send({ outcome: 'approve' }).expect(404);
  expect((await stranger.get('/api/orders')).body.total).toBe(0);
});

it('lets the buyer try again after a declined payment', async () => {
  const id = await orderWithPix();
  await simulate(id, 'decline').expect(200);
  expect((await read(id)).order.status).toBe('pending');

  await buyer.post(`/api/orders/${id}/payments`).expect(201);
  await simulate(id, 'approve').expect(200);
  expect((await read(id)).order.status).toBe('paid');
});

it('cancels an open order and refuses to pay it later', async () => {
  const id = await orderWithPix();
  await buyer.post(`/api/orders/${id}/cancel`).expect(200);
  const { order, payment } = await read(id);
  expect([order.status, payment.status]).toEqual(['cancelled', 'cancelled']);

  await simulate(id, 'approve').expect(409);
  await buyer.post(`/api/orders/${id}/payments`).expect(409);
});

it('does not cancel a paid order', async () => {
  const id = await orderWithPix();
  await simulate(id, 'approve');
  await buyer.post(`/api/orders/${id}/cancel`).expect(409);
  expect((await read(id)).order.status).toBe('paid');
});

it('records but ignores an approval that loses the race against a cancellation', async () => {
  const id = await orderWithPix();
  const act = gateway.act.bind(gateway);
  gateway.act = async (gatewayId, action) => {
    gateway.act = act;
    await buyer.post(`/api/orders/${id}/cancel`).expect(200);
    return act(gatewayId, action);
  };
  await simulate(id, 'approve');

  expect((await read(id)).order.status).toBe('cancelled');
  const { rows } = await db.query('SELECT to_status, applied FROM payment_events ORDER BY id DESC LIMIT 1');
  expect(rows[0]).toEqual({ to_status: 'approved', applied: false });
});

it('picks up an approval reported by the gateway query', async () => {
  const id = await orderWithPix();
  gateway.remoteStatus = 'approved';
  expect((await read(id)).order.status).toBe('paid');
});

it('expires overdue charges in the background job', async () => {
  const id = await orderWithPix();
  await makeOverdue(id);
  await payments.sweep();
  expect((await payments.latest(id))?.status).toBe('expired');
  await buyer.post(`/api/orders/${id}/payments`).expect(201);
});

it('accepts a payment made right before the deadline', async () => {
  const id = await orderWithPix();
  await makeOverdue(id);
  gateway.remoteStatus = 'approved';
  await payments.sweep();
  expect((await read(id)).order.status).toBe('paid');
});

it('survives a gateway outage', async () => {
  const id = await newOrder();
  gateway.down = true;
  await buyer.post(`/api/orders/${id}/payments`).expect(502);
  expect((await read(id)).payment.status).toBe('failed');

  gateway.down = false;
  await buyer.post(`/api/orders/${id}/payments`).expect(201);
  gateway.down = true;
  expect((await read(id)).payment.status).toBe('pending');
});

it('releases a charge interrupted by a crash', async () => {
  const id = await newOrder();
  await db.query(
    "INSERT INTO payments (order_id, amount_cents, created_at) VALUES ($1, 2900, now() - interval '5 minutes')",
    [id],
  );
  await buyer.post(`/api/orders/${id}/payments`).expect(409);
  await payments.sweep();
  await buyer.post(`/api/orders/${id}/payments`).expect(201);
});

it('paginates and filters the history', async () => {
  const paid = await orderWithPix();
  await simulate(paid, 'approve');
  await newOrder();
  await newOrder();

  const page = await buyer.get('/api/orders?page=2&pageSize=2').expect(200);
  expect([page.body.total, page.body.orders.length]).toEqual([3, 1]);
  const filtered = await buyer.get('/api/orders?status=paid').expect(200);
  expect(filtered.body.orders.map((o: { id: string }) => o.id)).toEqual([paid]);
});

it('does not expose the simulation route when it is turned off', async () => {
  const id = await orderWithPix();
  app = createApp({ db, payments, log, simulationEnabled: false });
  await request(app).post(`/api/orders/${id}/simulation`).send({ outcome: 'approve' }).expect(404);
});

it('limits writes per client', async () => {
  app = createApp({ db, payments, log, simulationEnabled: true, writesPerMinute: 1 });
  await request(app).post('/api/orders').expect(400);
  await request(app).post('/api/orders').expect(429);
});

it('lists, filters and searches the catalog', async () => {
  expect((await buyer.get('/api/products')).body.products).toHaveLength(6);
  expect((await buyer.get('/api/products?category=planilha')).body.products).toHaveLength(2);
  expect((await buyer.get('/api/products').query({ search: '100%' })).body.products).toHaveLength(0);
  await buyer.get('/api/products?category=x').expect(422);
  await buyer.get('/api/products/nope').expect(404);
});
