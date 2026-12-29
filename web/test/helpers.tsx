import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { App } from '../src/App';

type Handler = (init: RequestInit | undefined, url: URL) => { status?: number; body: unknown };

/** Answers "METHOD /path" with the given handlers and records every call. */
export function stubApi(routes: Record<string, Handler>) {
  const mock = vi.fn(async (path: string, init?: RequestInit) => {
    const url = new URL(path, 'http://localhost');
    const route = `${init?.method ?? 'GET'} ${url.pathname.replace('/api', '')}`;
    const handler = routes[route];
    if (!handler) throw new Error(`Unexpected request: ${route}`);
    const { status = 200, body } = handler(init, url);
    return new Response(JSON.stringify(body), { status });
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

export const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

export const court = {
  id: '1',
  slug: 'futsal-ginasio',
  name: 'Futsal do ginásio',
  kind: 'futsal',
  players: '5 contra 5',
  description: 'Descrição',
  address: 'Rua da Arquibancada, 45',
  priceCents: 15000,
  opensHour: 7,
  closesHour: 22,
};

export const bookingDetails = (bookingStatus: string, paymentStatus: string | null) => ({
  booking: {
    id: 'b1',
    courtName: court.name,
    courtAddress: court.address,
    startsAt: '2027-01-02T22:00:00.000Z',
    endsAt: '2027-01-02T23:30:00.000Z',
    amountCents: 15000,
    customerName: 'Ana Souza',
    customerEmail: 'ana@example.com',
    status: bookingStatus,
    holdUntil: new Date(Date.now() + 600_000).toISOString(),
    createdAt: '2026-12-29T12:00:00Z',
  },
  payment: paymentStatus && {
    id: 'p1',
    status: paymentStatus,
    amountCents: 15000,
    pixCode: paymentStatus === 'pending' ? 'PIX_CODE' : null,
  },
  simulationEnabled: true,
});
