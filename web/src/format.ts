import type { BookingStatus, CourtKind } from './api';

// The courts are in São Paulo, wherever the visitor is.
const timeZone = 'America/Sao_Paulo';
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const slot = new Intl.DateTimeFormat('pt-BR', {
  timeZone,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: 'numeric',
});
const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone });
const weekday = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short' });
const longDay = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });

export const formatMoney = (cents: number) => currency.format(cents / 100);

export function formatSlot(iso: string): string {
  const parts = Object.fromEntries(slot.formatToParts(new Date(iso)).map((part) => [part.type, part.value]));
  return `${parts.weekday}, ${parts.day} de ${parts.month}, às ${Number(parts.hour)}h`;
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
