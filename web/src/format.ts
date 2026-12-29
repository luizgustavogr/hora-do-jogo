import type { Category, OrderStatus } from './api';

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export const formatMoney = (cents: number) => currency.format(cents / 100);
export const formatDate = (iso: string) => date.format(new Date(iso));

export function formatCountdown(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export const CATEGORY_LABEL: Record<Category, string> = {
  planilha: 'Planilha',
  documento: 'Documento',
  checklist: 'Checklist',
};

export const ORDER_LABEL: Record<OrderStatus, string> = {
  pending: 'Aguardando pagamento',
  paid: 'Pago',
  cancelled: 'Cancelado',
};
