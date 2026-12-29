import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { orderDetails, product, renderAt, stubApi } from './helpers';

const productRoute = { 'GET /products/preco-por-hora': () => ({ body: { product } }) };

async function fillAndSubmit(name: string, email: string) {
  await userEvent.type(await screen.findByLabelText('Nome completo'), name);
  await userEvent.type(screen.getByLabelText('E-mail'), email);
  await userEvent.click(screen.getByRole('button', { name: 'Gerar Pix' }));
}

it('points out invalid fields without calling the API', async () => {
  const fetchMock = stubApi(productRoute);
  renderAt('/modelos/preco-por-hora');
  await fillAndSubmit('A', 'ana@');

  expect(screen.getByLabelText('Nome completo')).toHaveFocus();
  expect(screen.getByLabelText('E-mail')).toHaveAccessibleDescription(/e-mail válido/);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('creates the order, opens the Pix and shows it', async () => {
  stubApi({
    ...productRoute,
    'POST /orders': () => ({ status: 201, body: orderDetails('pending', null) }),
    'POST /orders/o1/payments': () => ({ status: 201, body: {} }),
    'GET /orders/o1': () => ({ body: orderDetails('pending', 'pending') }),
  });
  renderAt('/modelos/preco-por-hora');
  await fillAndSubmit('Ana Souza', 'ana@example.com');

  expect(await screen.findByRole('heading', { name: 'Aguardando o pagamento' })).toBeVisible();
  expect(screen.getByLabelText('Pix copia e cola')).toHaveValue('PIX_CODE');
});

it('reuses the idempotency key when the buyer retries', async () => {
  const keys: unknown[] = [];
  stubApi({
    ...productRoute,
    'POST /orders': (init) => {
      keys.push((init?.headers as Record<string, string>)['idempotency-key']);
      return { status: 500, body: { error: { code: 'internal_error', message: 'Algo deu errado.' } } };
    },
  });
  renderAt('/modelos/preco-por-hora');
  await fillAndSubmit('Ana Souza', 'ana@example.com');
  expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado.');
  await userEvent.click(screen.getByRole('button', { name: 'Gerar Pix' }));
  await screen.findByRole('alert');

  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
});
