export type CourtKind = 'society' | 'futsal' | 'campo' | 'futevolei' | 'tenis';

export interface Court {
  id: string;
  slug: string;
  name: string;
  kind: CourtKind;
  players: string;
  description: string;
  address: string;
  priceCents: number;
  opensHour: number;
  closesHour: number;
}

export type Duration = 60 | 90 | 120;

export interface Slot {
  /** Such as "19:30". */
  time: string;
  status: 'free' | 'taken' | 'past';
}

export type BookingStatus = 'pending' | 'paid' | 'cancelled' | 'expired';

export interface Booking {
  id: string;
  courtName: string;
  courtAddress: string;
  startsAt: string;
  endsAt: string;
  amountCents: number;
  customerName: string;
  customerEmail: string;
  status: BookingStatus;
  holdUntil: string;
  createdAt: string;
}

export type PaymentStatus = 'creating' | 'pending' | 'approved' | 'declined' | 'cancelled' | 'expired' | 'failed';

export interface Payment {
  id: string;
  status: PaymentStatus;
  amountCents: number;
  pixCode: string | null;
}

export interface BookingDetails {
  booking: Booking;
  payment: Payment | null;
  simulationEnabled: boolean;
}

export interface NewBooking {
  courtSlug: string;
  date: string;
  time: string;
  duration: Duration;
  customer: { name: string; email: string };
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, options: { method?: string; body?: unknown; key?: string } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      headers: {
        ...(options.body !== undefined && { 'content-type': 'application/json' }),
        ...(options.key && { 'idempotency-key': options.key }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, 'offline', 'Sem conexão. Verifique sua internet.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new ApiError(
      response.status,
      data?.error?.code ?? 'unknown',
      data?.error?.message ?? 'O servidor não respondeu como esperado. Tente novamente.',
    );
  }
  return data as T;
}

export const api = {
  courts: (kind: CourtKind | '') => request<{ courts: Court[] }>(`/courts${kind && `?kind=${kind}`}`),
  court: (slug: string) => request<{ court: Court }>(`/courts/${encodeURIComponent(slug)}`),
  slots: (slug: string, date: string, duration: Duration) =>
    request<{ date: string; duration: Duration; slots: Slot[] }>(`/courts/${encodeURIComponent(slug)}/slots?date=${date}&duration=${duration}`),
  createBooking: (key: string, body: NewBooking) =>
    request<{ booking: Booking }>('/bookings', { method: 'POST', key, body }),
  bookings: (page: number, status: BookingStatus | '') =>
    request<{ bookings: Booking[]; page: number; pageSize: number; total: number }>(
      `/bookings?page=${page}${status && `&status=${status}`}`,
    ),
  booking: (id: string) => request<BookingDetails>(`/bookings/${id}`),
  startPayment: (id: string) => request<{ payment: Payment }>(`/bookings/${id}/payments`, { method: 'POST' }),
  cancelBooking: (id: string) => request<{ booking: Booking }>(`/bookings/${id}/cancel`, { method: 'POST' }),
  simulate: (id: string, outcome: 'approve' | 'decline' | 'expire') =>
    request<{ payment: Payment }>(`/bookings/${id}/simulation`, { method: 'POST', body: { outcome } }),
};
