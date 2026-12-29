import type { BookingStatus, CourtKind, Duration } from './api';

// The courts are in São Paulo, wherever the visitor is.
const timeZone = 'America/Sao_Paulo';
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dayOf = new Intl.DateTimeFormat('pt-BR', { timeZone, weekday: 'long', day: 'numeric', month: 'long' });
const timeOf = new Intl.DateTimeFormat('pt-BR', { timeZone, hour: '2-digit', minute: '2-digit' });
const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone });
const weekday = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short' });
const longDay = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });

export const formatMoney = (cents: number) => currency.format(cents / 100);

/** "19:30" as people write it: "19h30". */
export function formatTime(time: string): string {
  const [hour, minute] = time.split(':');
  return `${Number(hour)}h${minute === '00' ? '' : minute}`;
}

export const formatRange = (from: string, to: string) => `das ${formatTime(from)} às ${formatTime(to)}`;

export function formatSlot(startsAt: string, endsAt: string): string {
  const [start, end] = [new Date(startsAt), new Date(endsAt)];
  return `${dayOf.format(start)}, ${formatRange(timeOf.format(start), timeOf.format(end))}`;
}

const shortDay = new Intl.DateTimeFormat('pt-BR', { timeZone, day: 'numeric', month: 'short' });

export function dayAndMonth(iso: string) {
  const parts = Object.fromEntries(shortDay.formatToParts(new Date(iso)).map((part) => [part.type, part.value]));
  return { day: parts.day, month: parts.month?.replace('.', '') };
}

export function addMinutes(time: string, minutes: number): string {
  const [hour, minute] = time.split(':').map(Number) as [number, number];
  const total = hour * 60 + minute + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function formatCountdown(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export interface Day {
  date: string;
  weekday: string;
  day: number;
  label: string;
}

/** Bookable days, starting today in São Paulo. */
export function nextDays(count: number, now = Date.now()): Day[] {
  const today = Date.parse(isoDay.format(now));
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(today + index * 86_400_000);
    return {
      date: date.toISOString().slice(0, 10),
      weekday: index === 0 ? 'hoje' : weekday.format(date).replace('.', ''),
      day: date.getUTCDate(),
      label: longDay.format(date),
    };
  });
}

export const DURATION_LABEL: Record<Duration, string> = { 60: '1h', 90: '1h30', 120: '2h' };
export const DURATIONS: Duration[] = [60, 90, 120];

export const priceFor = (centsPerHour: number, duration: Duration) => Math.round((centsPerHour * duration) / 60);

export const KIND_LABEL: Record<CourtKind, string> = {
  society: 'Society',
  futsal: 'Futsal',
  campo: 'Campo',
  futevolei: 'Futevôlei',
  'beach-tenis': 'Beach tênis',
};

export const BOOKING_LABEL: Record<BookingStatus, string> = {
  pending: 'Aguardando Pix',
  paid: 'Confirmada',
  cancelled: 'Cancelada',
  expired: 'Vencida',
};
