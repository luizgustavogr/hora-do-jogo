import type { Booking } from './repository.js';

const HOUR_MS = 60 * 60 * 1000;
const utc = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
const escapeText = (text: string) => text.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');

export const toCalendarEvent = (booking: Booking) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//quadras//reservas//PT',
    'BEGIN:VEVENT',
    `UID:${booking.id}@quadras`,
    `DTSTAMP:${utc(booking.createdAt)}`,
    `DTSTART:${utc(booking.startsAt)}`,
    `DTEND:${utc(new Date(booking.startsAt.getTime() + HOUR_MS))}`,
    `SUMMARY:${escapeText(`Futebol: ${booking.courtName}`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
