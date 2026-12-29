import { TIME_ZONE, type Court } from '../courts/repository.js';
import type { Db } from '../db/pool.js';

export type BookingStatus = 'pending' | 'paid' | 'cancelled' | 'expired';

export interface Booking {
  id: string;
  courtId: string;
  courtName: string;
  startsAt: Date;
  amountCents: number;
  customerName: string;
  customerEmail: string;
  status: BookingStatus;
  holdUntil: Date;
  createdAt: Date;
}

export interface NewBooking {
  buyerHash: string;
  idempotencyKey: string;
  court: Court;
  date: string;
  hour: number;
  customerName: string;
  customerEmail: string;
  holdMinutes: number;
}

const COLUMNS = `id, court_id AS "courtId", court_name AS "courtName", starts_at AS "startsAt",
  amount_cents AS "amountCents", customer_name AS "customerName", customer_email AS "customerEmail",
  status, hold_until AS "holdUntil", created_at AS "createdAt"`;

/** Returns null when a unique index refuses the row: the slot is taken or the idempotency key was used. */
export async function insertBooking(db: Db, input: NewBooking): Promise<Booking | null> {
  const { rows } = await db.query<Booking>(
    `INSERT INTO bookings (buyer_hash, idempotency_key, court_id, court_name, amount_cents,
       starts_at, customer_name, customer_email, hold_until)
     VALUES ($1, $2, $3, $4, $5, ($6::date + make_interval(hours => $7)) AT TIME ZONE $8, $9, $10,
       now() + make_interval(secs => $11))
     ON CONFLICT DO NOTHING
     RETURNING ${COLUMNS}`,
    [
      input.buyerHash,
      input.idempotencyKey,
      input.court.id,
      input.court.name,
      input.court.priceCents,
      input.date,
      input.hour,
      TIME_ZONE,
      input.customerName,
      input.customerEmail,
      input.holdMinutes * 60,
    ],
  );
  return rows[0] ?? null;
}

/** `sameSlot` tells whether the stored booking is for the given court and time. */
export async function findByIdempotencyKey(
  db: Db,
  buyerHash: string,
  key: string,
  slot: { courtId: string; date: string; hour: number },
) {
  const { rows } = await db.query<Booking & { sameSlot: boolean }>(
    `SELECT ${COLUMNS},
       court_id = $3 AND starts_at = ($4::date + make_interval(hours => $5)) AT TIME ZONE $6 AS "sameSlot"
     FROM bookings WHERE buyer_hash = $1 AND idempotency_key = $2`,
    [buyerHash, key, slot.courtId, slot.date, slot.hour, TIME_ZONE],
  );
  return rows[0] ?? null;
}

export async function findBooking(db: Db, buyerHash: string, id: string): Promise<Booking | null> {
  const { rows } = await db.query<Booking>(`SELECT ${COLUMNS} FROM bookings WHERE id = $1 AND buyer_hash = $2`, [
    id,
    buyerHash,
  ]);
  return rows[0] ?? null;
}

export async function listBookings(
  db: Db,
  buyerHash: string,
  { status, page, pageSize }: { status?: BookingStatus; page: number; pageSize: number },
): Promise<{ bookings: Booking[]; total: number }> {
  const filter = 'WHERE buyer_hash = $1 AND ($2::text IS NULL OR status = $2)';
  const [items, count] = await Promise.all([
    db.query<Booking>(`SELECT ${COLUMNS} FROM bookings ${filter} ORDER BY created_at DESC, id LIMIT $3 OFFSET $4`, [
      buyerHash,
      status ?? null,
      pageSize,
      (page - 1) * pageSize,
    ]),
    db.query<{ total: number }>(`SELECT count(*)::int AS total FROM bookings ${filter}`, [buyerHash, status ?? null]),
  ]);
  return { bookings: items.rows, total: count.rows[0]!.total };
}
