import type { Db } from '../db/pool.js';

export const TIME_ZONE = 'America/Sao_Paulo';
/** Today plus the next 13 days. */
export const BOOKING_WINDOW_DAYS = 14;
/** Minutes. */
export const DURATIONS = [60, 90, 120] as const;
export type Duration = (typeof DURATIONS)[number];

export interface Court {
  id: string;
  slug: string;
  name: string;
  kind: 'society' | 'futsal' | 'campo' | 'futevolei' | 'tenis';
  players: string;
  description: string;
  address: string;
  priceCents: number;
  opensHour: number;
  closesHour: number;
}

export interface Slot {
  /** Local start time, such as "19:30". */
  time: string;
  status: 'free' | 'taken' | 'past';
}

const COLUMNS = `id, slug, name, kind, players, description, address, price_cents AS "priceCents",
  opens_hour AS "opensHour", closes_hour AS "closesHour"`;

export async function listCourts(db: Db, kind?: string): Promise<Court[]> {
  const { rows } = await db.query<Court>(
    `SELECT ${COLUMNS} FROM courts WHERE active AND ($1::text IS NULL OR kind = $1) 
     ORDER BY array_position(ARRAY['society', 'futsal', 'campo', 'futevolei', 'tenis'], kind), name`,
    [kind ?? null],
  );
  return rows;
}

export async function findCourt(db: Db, slug: string): Promise<Court | null> {
  const { rows } = await db.query<Court>(`SELECT ${COLUMNS} FROM courts WHERE active AND slug = $1`, [slug]);
  return rows[0] ?? null;
}

/** Every half hour at which a booking of this length fits. Empty when the date is outside the booking window. */
export async function listSlots(db: Db, courtId: string, date: string, duration: Duration): Promise<Slot[]> {
  const { rows } = await db.query<Slot>(
    `SELECT to_char(local_start, 'HH24:MI') AS time, CASE
       WHEN starts_at <= now() THEN 'past'
       WHEN EXISTS (
         SELECT 1 FROM bookings b
         WHERE b.court_id = $1 AND b.status IN ('pending', 'paid')
           AND tstzrange(b.starts_at, b.ends_at) && tstzrange(slot.starts_at, slot.starts_at + make_interval(mins => $5))
       ) THEN 'taken'
       ELSE 'free' END AS status
     FROM (
       SELECT local_start, local_start AT TIME ZONE $3 AS starts_at
       FROM courts,
         generate_series(opens_hour * 60, closes_hour * 60 - $5, 30) AS minute,
         LATERAL (SELECT $2::date + make_interval(mins => minute) AS local_start) AS start
       WHERE id = $1
         AND $2::date - (now() AT TIME ZONE $3)::date BETWEEN 0 AND $4::int - 1
     ) AS slot
     ORDER BY local_start`,
    [courtId, date, TIME_ZONE, BOOKING_WINDOW_DAYS, duration],
  );
  return rows;
}
