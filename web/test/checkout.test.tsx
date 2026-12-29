import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { bookingDetails, court, renderAt, stubApi } from './helpers';

const courtRoutes = {
  'GET /courts/futsal-ginasio': () => ({ body: { court } }),
  'GET /courts/futsal-ginasio/slots': (_init: unknown, url: URL) => ({
    body: {
      date: url.searchParams.get('date'),
      duration: Number(url.searchParams.get('duration')),
      slots: [
        { time: '18:30', status: 'taken' },
        { time: '19:00', status: 'free' },
      ],
    },
  }),
};

async function fillAndSubmit(name: string, email: string) {
  await userEvent.type(await screen.findByLabelText('Nome completo'), name);
  await userEvent.type(screen.getByLabelText('E-mail'), email);
  await userEvent.click(screen.getByRole('button', { name: 'Reservar e gerar Pix' }));
}

const pickHour = async () => userEvent.click(await screen.findByRole('button', { name: '19h' }));

it('does not let a taken slot be chosen', async () => {
  stubApi(courtRoutes);
  renderAt('/quadras/futsal-ginasio');
  expect(await screen.findByRole('button', { name: '18h30 indisponível' })).toBeDisabled();
});

it('asks for the slot and points out invalid fields without calling the API', async () => {
  const fetchMock = stubApi(courtRoutes);
  renderAt('/quadras/futsal-ginasio');
  await fillAndSubmit('A', 'ana@');
  expect(screen.getByRole('alert')).toHaveTextContent('Escolha um horário');

  await pickHour();
  await userEvent.click(screen.getByRole('button', { name: 'Reservar e gerar Pix' }));
  expect(screen.getByLabelText('Nome completo')).toHaveFocus();
  expect(screen.getByLabelText('E-mail')).toHaveAccessibleDescription(/e-mail válido/);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('books the slot, opens the Pix and shows it', async () => {
  let sent: { time: string; duration: number } | undefined;
  stubApi({
    ...courtRoutes,
    'POST /bookings': (init) => {
      sent = JSON.parse(init?.body as string);
      return { status: 201, body: bookingDetails('pending', null) };
    },
    'POST /bookings/b1/payments': () => ({ status: 201, body: {} }),
    'GET /bookings/b1': () => ({ body: bookingDetails('pending', 'pending') }),
  });
  renderAt('/quadras/futsal-ginasio');
  await userEvent.click(await screen.findByRole('button', { name: '1h30' }));
  await pickHour();
  expect(screen.getByText(/das 19h às 20h30$/)).toBeVisible();
  expect(screen.getByText('R$ 225,00')).toBeVisible();
  await fillAndSubmit('Ana Souza', 'ana@example.com');

  expect(await screen.findByRole('heading', { name: 'Aguardando o Pix' })).toBeVisible();
  expect(screen.getByLabelText('Pix copia e cola')).toHaveValue('PIX_CODE');
  expect(screen.getByText('sábado, 2 de janeiro, das 19h às 20h30')).toBeVisible();
  expect(sent).toMatchObject({ time: '19:00', duration: 90 });
});

it('reloads the slots when someone else was faster', async () => {
  const fetchMock = stubApi({
    ...courtRoutes,
    'POST /bookings': () => ({
      status: 409,
      body: { error: { code: 'slot_taken', message: 'Alguém acabou de reservar esse horário.' } },
    }),
  });
  renderAt('/quadras/futsal-ginasio');
  await pickHour();
  await fillAndSubmit('Ana Souza', 'ana@example.com');

  expect(await screen.findByRole('alert')).toHaveTextContent('Alguém acabou de reservar');
  await waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => url.includes('/slots'))).toHaveLength(2));
  expect(await screen.findByRole('button', { name: '19h' })).toHaveAttribute('aria-pressed', 'false');
});

it('reuses the idempotency key when the buyer retries', async () => {
  const keys: unknown[] = [];
  stubApi({
    ...courtRoutes,
    'POST /bookings': (init) => {
      keys.push((init!.headers as Record<string, string>)['idempotency-key']);
      return { status: 500, body: { error: { code: 'internal_error', message: 'Algo deu errado.' } } };
    },
  });
  renderAt('/quadras/futsal-ginasio');
  await pickHour();
  await fillAndSubmit('Ana Souza', 'ana@example.com');
  expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado.');
  await userEvent.click(screen.getByRole('button', { name: 'Reservar e gerar Pix' }));
  await waitFor(() => expect(keys).toHaveLength(2));
  expect(keys[0]).toBe(keys[1]);
});
