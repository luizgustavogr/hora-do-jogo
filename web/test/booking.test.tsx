import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { bookingDetails, renderAt, stubApi } from './helpers';

it.each([
  ['paid', 'approved', 'Quadra confirmada', 'Voltar para a tela inicial'],
  ['pending', 'declined', 'Pagamento recusado', 'Gerar outro Pix'],
  ['pending', 'failed', 'Não deu para gerar o Pix', 'Gerar outro Pix'],
  ['expired', 'expired', 'O tempo acabou', 'Voltar para a tela inicial'],
  ['cancelled', 'cancelled', 'Reserva cancelada', 'Voltar para a tela inicial'],
])('booking %s with payment %s shows "%s"', async (booking, payment, title, action) => {
  stubApi({ 'GET /bookings/b1': () => ({ body: bookingDetails(booking, payment) }) });
  renderAt('/reservas/b1');
  expect(await screen.findByRole('heading', { name: title })).toBeVisible();
  expect(screen.getByText(action)).toBeVisible();
  expect(screen.getByText('Rua da Arquibancada, 45')).toBeVisible();
});

it('moves to confirmed after the simulation', async () => {
  let status = ['pending', 'pending'] as [string, string];
  stubApi({
    'GET /bookings/b1': () => ({ body: bookingDetails(...status) }),
    'POST /bookings/b1/simulation': () => {
      status = ['paid', 'approved'];
      return { body: {} };
    },
  });
  renderAt('/reservas/b1');
  await userEvent.click(await screen.findByRole('button', { name: 'Aprovar' }));
  expect(await screen.findByRole('heading', { name: 'Quadra confirmada' })).toBeVisible();
});

it('keeps the booking on screen when an action fails', async () => {
  stubApi({
    'GET /bookings/b1': () => ({ body: bookingDetails('pending', 'pending') }),
    'POST /bookings/b1/cancel': () => ({
      status: 502,
      body: { error: { code: 'gateway_unavailable', message: 'O serviço de pagamento não respondeu.' } },
    }),
  });
  renderAt('/reservas/b1');
  await userEvent.click(await screen.findByRole('button', { name: 'Cancelar reserva' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('não respondeu');
  expect(screen.getByLabelText('Pix copia e cola')).toBeVisible();
});

it('says when the booking does not exist', async () => {
  stubApi({
    'GET /bookings/b1': () => ({
      status: 404,
      body: { error: { code: 'not_found', message: 'Reserva não encontrada.' } },
    }),
  });
  renderAt('/reservas/b1');
  expect(await screen.findByRole('alert')).toHaveTextContent('Reserva não encontrada.');
});
