export type Category = 'planilha' | 'documento' | 'checklist';

export interface Product {
  id: string;
  slug: string;
  name: string;
  category: Category;
  summary: string;
  description: string;
  priceCents: number;
}

export type OrderStatus = 'pending' | 'paid' | 'cancelled';

export interface Order {
  id: string;
  productName: string;
  amountCents: number;
  customerName: string;
  customerEmail: string;
  status: OrderStatus;
  createdAt: string;
}

export type PaymentStatus = 'creating' | 'pending' | 'approved' | 'declined' | 'cancelled' | 'expired' | 'failed';

export interface Payment {
  id: string;
  status: PaymentStatus;
  amountCents: number;
  pixCode: string | null;
  expiresAt: string | null;
}

export interface OrderDetails {
  order: Order;
  payment: Payment | null;
  simulationEnabled: boolean;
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
    throw new ApiError(0, 'offline', 'Sem conexão com a loja. Verifique sua internet.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new ApiError(
      response.status,
      data?.error?.code ?? 'unknown',
      data?.error?.message ?? 'A loja não respondeu como esperado. Tente novamente.',
    );
  }
  return data as T;
}

export const api = {
  products: (category: Category | '', search: string) => {
    const query = new URLSearchParams();
    if (category) query.set('category', category);
    if (search) query.set('search', search);
    return request<{ products: Product[] }>(`/products?${query}`);
  },
  product: (slug: string) => request<{ product: Product }>(`/products/${encodeURIComponent(slug)}`),
  createOrder: (key: string, productSlug: string, customer: { name: string; email: string }) =>
    request<{ order: Order }>('/orders', { method: 'POST', key, body: { productSlug, customer } }),
  orders: (page: number, status: OrderStatus | '') =>
    request<{ orders: Order[]; page: number; pageSize: number; total: number }>(
      `/orders?page=${page}${status && `&status=${status}`}`,
    ),
  order: (id: string) => request<OrderDetails>(`/orders/${id}`),
  startPayment: (id: string) => request<{ payment: Payment }>(`/orders/${id}/payments`, { method: 'POST' }),
  cancelOrder: (id: string) => request<{ order: Order }>(`/orders/${id}/cancel`, { method: 'POST' }),
  simulate: (id: string, outcome: 'approve' | 'decline' | 'expire') =>
    request<{ payment: Payment }>(`/orders/${id}/simulation`, { method: 'POST', body: { outcome } }),
};
