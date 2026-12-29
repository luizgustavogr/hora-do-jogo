import { TIME_ZONE, type Court, type Duration } from '../courts/repository.js';
import type { Db } from '../db/pool.js';

export type BookingStatus = 'pending' | 'paid' | 'cancelled' | 'expired';

export interface Booking {
  id: string;
  courtId: string;
  courtName: string;
  courtAddress: string;
  startsAt: Date;
  endsAt: Date;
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
  time: string;
  duration: Duration;
  customerName: string;
  customerEmail: string;
  holdMinutes: number;
}

const COLUMNS = `id, court_id AS "courtId", court_name AS "courtName",
  (SELECT address FROM courts WHERE courts.id = court_id) AS "courtAddress", starts_at AS "startsAt",
  ends_at AS "endsAt",
  amount_cents AS "amountCents", customer_name AS "customerName", customer_email AS "customerEmail",
  status, hold_until AS "holdUntil", created_at AS "createdAt"`;

/** Returns null when a constraint refuses the row: the time is taken or the idempotency key was used. */
export async function insertBooking(db: Db, input: NewBooking): Promise<Booking | null> {
  const { rows } = await db.query<Booking>(
    `INSERT INTO bookings (buyer_hash, idempotency_key, court_id, court_name, amount_cents,
       starts_at, ends_at, customer_name, customer_email, hold_until)
     VALUES ($1, $2, $3, $4, $5, ($6::date + $7::time) AT TIME ZONE $8,
       ($6::date + $7::time) AT TIME ZONE $8 + make_interval(mins => $9), $10, $11,
       now() + make_interval(secs => $12))
     ON CONFLICT DO NOTHING
     RETURNING ${COLUMNS}`,
    [
      input.buyerHash,
      input.idempotencyKey,
      input.court.id,
      input.court.name,
      Math.round((input.court.priceCents * input.duration) / 60),
      input.date,
      input.time,
      TIME_ZONE,
      input.duration,
      input.customerName,
      input.customerEmail,
      input.holdMinutes * 60,
    ],
  );
  return rows[0] ?? null;
}

/** `sameSlot` tells whether the stored booking is for the given court, time and length. */
export async function findByIdempotencyKey(
  db: Db,
  buyerHash: string,
  key: string,
  slot: { courtId: string; date: string; time: string; duration: Duration },
) {
  const { rows } = await db.query<Booking & { sameSlot: boolean }>(
    `SELECT ${COLUMNS},
       court_id = $3 AND starts_at = ($4::date + $5::time) AT TIME ZONE $6
         AND ends_at - starts_at = make_interval(mins => $7) AS "sameSlot"
     FROM bookings WHERE buyer_hash = $1 AND idempotency_key = $2`,
    [buyerHash, key, slot.courtId, slot.date, slot.time, TIME_ZONE, slot.duration],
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
