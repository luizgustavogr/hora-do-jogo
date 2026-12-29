import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { App } from '../src/App';

type Handler = (init?: RequestInit) => { status?: number; body: unknown };

/** Answers "METHOD /path" with the given handlers and records every call. */
export function stubApi(routes: Record<string, Handler>) {
  const mock = vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace('/api', '').split('?')[0];
    const handler = routes[`${init?.method ?? 'GET'} ${path}`];
    if (!handler) throw new Error(`Unexpected request: ${init?.method} ${url}`);
    const { status = 200, body } = handler(init);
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

export const product = {
  id: '1',
  slug: 'preco-por-hora',
  name: 'Quanto cobrar por hora',
  category: 'planilha',
  summary: 'Resumo',
  description: 'Descrição',
  priceCents: 2900,
};

export const orderDetails = (orderStatus: string, paymentStatus: string | null) => ({
  order: {
    id: 'o1',
    productName: product.name,
    amountCents: 2900,
    customerName: 'Ana Souza',
    customerEmail: 'ana@example.com',
    status: orderStatus,
    createdAt: '2026-12-29T12:00:00Z',
  },
  payment: paymentStatus && {
    id: 'p1',
    status: paymentStatus,
    amountCents: 2900,
    pixCode: paymentStatus === 'pending' ? 'PIX_CODE' : null,
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
  },
  simulationEnabled: true,
});
