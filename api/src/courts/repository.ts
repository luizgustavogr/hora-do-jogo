import type { Db } from '../db/pool.js';

export const TIME_ZONE = 'America/Sao_Paulo';
/** Today plus the next 13 days. */
export const BOOKING_WINDOW_DAYS = 14;

export interface Court {
  id: string;
  slug: string;
  name: string;
  kind: 'society' | 'futsal' | 'campo' | 'futevolei' | 'beach-tenis';
  players: string;
  description: string;
  priceCents: number;
  opensHour: number;
  closesHour: number;
}

export interface Slot {
  hour: number;
  status: 'free' | 'taken' | 'past';
}

const COLUMNS = `id, slug, name, kind, players, description, price_cents AS "priceCents",
  opens_hour AS "opensHour", closes_hour AS "closesHour"`;

export async function listCourts(db: Db, kind?: string): Promise<Court[]> {
  const { rows } = await db.query<Court>(
    `SELECT ${COLUMNS} FROM courts WHERE active AND ($1::text IS NULL OR kind = $1) ORDER BY kind DESC, name`,
    [kind ?? null],
  );
  return rows;
}

export async function findCourt(db: Db, slug: string): Promise<Court | null> {
  const { rows } = await db.query<Court>(`SELECT ${COLUMNS} FROM courts WHERE active AND slug = $1`, [slug]);
  return rows[0] ?? null;
}

/** One-hour slots of a local day. Empty when the date is outside the booking window. */
export async function listSlots(db: Db, courtId: string, date: string): Promise<Slot[]> {
  const { rows } = await db.query<Slot>(
    `SELECT hour, CASE
       WHEN starts_at <= now() THEN 'past'
       WHEN EXISTS (
         SELECT 1 FROM bookings b
         WHERE b.court_id = $1 AND b.starts_at = slot.starts_at AND b.status IN ('pending', 'paid')
       ) THEN 'taken'
       ELSE 'free' END AS status
     FROM (
       SELECT hour, ($2::date + make_interval(hours => hour)) AT TIME ZONE $3 AS starts_at
       FROM courts, generate_series(opens_hour, closes_hour - 1) AS hour
       WHERE id = $1
         AND $2::date - (now() AT TIME ZONE $3)::date BETWEEN 0 AND $4::int - 1
     ) AS slot
     ORDER BY hour`,
    [courtId, date, TIME_ZONE, BOOKING_WINDOW_DAYS],
  );
  return rows;
}
