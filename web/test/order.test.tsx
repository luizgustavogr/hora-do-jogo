import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { orderDetails, renderAt, stubApi } from './helpers';

it.each([
  ['paid', 'approved', 'Pagamento aprovado', 'Baixar arquivo'],
  ['pending', 'declined', 'Pagamento recusado', 'Gerar outro Pix'],
  ['pending', 'expired', 'O Pix venceu', 'Gerar outro Pix'],
  ['pending', 'failed', 'Não deu para gerar o Pix', 'Gerar outro Pix'],
  ['cancelled', 'cancelled', 'Pedido cancelado', 'Ver outros modelos'],
])('order %s with payment %s shows "%s"', async (order, payment, title, action) => {
  stubApi({ 'GET /orders/o1': () => ({ body: orderDetails(order, payment) }) });
  renderAt('/pedidos/o1');
  expect(await screen.findByRole('heading', { name: title })).toBeVisible();
  expect(screen.getByText(action)).toBeVisible();
});

it('moves to approved after the simulation', async () => {
  let status = ['pending', 'pending'] as [string, string];
  stubApi({
    'GET /orders/o1': () => ({ body: orderDetails(...status) }),
    'POST /orders/o1/simulation': () => {
      status = ['paid', 'approved'];
      return { body: {} };
    },
  });
  renderAt('/pedidos/o1');
  await userEvent.click(await screen.findByRole('button', { name: 'Aprovar' }));
  expect(await screen.findByRole('heading', { name: 'Pagamento aprovado' })).toBeVisible();
});

it('keeps the order on screen when an action fails', async () => {
  stubApi({
    'GET /orders/o1': () => ({ body: orderDetails('pending', 'pending') }),
    'POST /orders/o1/cancel': () => ({
      status: 502,
      body: { error: { code: 'gateway_unavailable', message: 'O serviço de pagamento não respondeu.' } },
    }),
  });
  renderAt('/pedidos/o1');
  await userEvent.click(await screen.findByRole('button', { name: 'Cancelar pedido' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('não respondeu');
  expect(screen.getByLabelText('Pix copia e cola')).toBeVisible();
});

it('says when the order does not exist', async () => {
  stubApi({
    'GET /orders/o1': () => ({ status: 404, body: { error: { code: 'not_found', message: 'Pedido não encontrado.' } } }),
  });
  renderAt('/pedidos/o1');
  expect(await screen.findByRole('alert')).toHaveTextContent('Pedido não encontrado.');
});
