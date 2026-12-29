import type { Db } from '../db/pool.js';

export type OrderStatus = 'pending' | 'paid' | 'cancelled';

export interface Order {
  id: string;
  productId: string;
  productName: string;
  amountCents: number;
  customerName: string;
  customerEmail: string;
  status: OrderStatus;
  createdAt: Date;
}

export interface NewOrder {
  buyerHash: string;
  idempotencyKey: string;
  productSlug: string;
  customerName: string;
  customerEmail: string;
}

const COLUMNS = `id, product_id AS "productId", product_name AS "productName", amount_cents AS "amountCents",
  customer_name AS "customerName", customer_email AS "customerEmail", status, created_at AS "createdAt"`;

/** The price always comes from the catalog. Returns null when the product is missing or the key was already used. */
export async function insertOrder(db: Db, input: NewOrder): Promise<Order | null> {
  const { rows } = await db.query<Order>(
    `INSERT INTO orders
       (buyer_hash, idempotency_key, product_id, product_name, amount_cents, customer_name, customer_email)
     SELECT $1, $2, id, name, price_cents, $4, $5 FROM products WHERE slug = $3 AND active
     ON CONFLICT (buyer_hash, idempotency_key) DO NOTHING
     RETURNING ${COLUMNS}`,
    [input.buyerHash, input.idempotencyKey, input.productSlug, input.customerName, input.customerEmail],
  );
  return rows[0] ?? null;
}

export async function findByIdempotencyKey(db: Db, buyerHash: string, key: string) {
  const { rows } = await db.query<Order & { productSlug: string }>(
    `SELECT ${COLUMNS}, (SELECT slug FROM products p WHERE p.id = product_id) AS "productSlug"
     FROM orders WHERE buyer_hash = $1 AND idempotency_key = $2`,
    [buyerHash, key],
  );
  return rows[0] ?? null;
}

export async function findOrder(db: Db, buyerHash: string, id: string): Promise<Order | null> {
  const { rows } = await db.query<Order>(`SELECT ${COLUMNS} FROM orders WHERE id = $1 AND buyer_hash = $2`, [
    id,
    buyerHash,
  ]);
  return rows[0] ?? null;
}

export async function listOrders(
  db: Db,
  buyerHash: string,
  { status, page, pageSize }: { status?: OrderStatus; page: number; pageSize: number },
): Promise<{ orders: Order[]; total: number }> {
  const filter = 'WHERE buyer_hash = $1 AND ($2::text IS NULL OR status = $2)';
  const [items, count] = await Promise.all([
    db.query<Order>(`SELECT ${COLUMNS} FROM orders ${filter} ORDER BY created_at DESC, id LIMIT $3 OFFSET $4`, [
      buyerHash,
      status ?? null,
      pageSize,
      (page - 1) * pageSize,
    ]),
    db.query<{ total: number }>(`SELECT count(*)::int AS total FROM orders ${filter}`, [buyerHash, status ?? null]),
  ]);
  return { orders: items.rows, total: count.rows[0]!.total };
}

export async function findOrderFile(db: Db, orderId: string): Promise<string | null> {
  const { rows } = await db.query<{ file_name: string }>(
    `SELECT p.file_name FROM orders o JOIN products p ON p.id = o.product_id
     WHERE o.id = $1 AND o.status = 'paid'`,
    [orderId],
  );
  return rows[0]?.file_name ?? null;
}
