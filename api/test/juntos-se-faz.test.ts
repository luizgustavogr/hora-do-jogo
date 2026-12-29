import { afterEach, expect, it, vi } from 'vitest';
import { JuntosSeFazGateway } from '../src/payments/juntos-se-faz.js';

const gateway = new JuntosSeFazGateway({ baseUrl: 'https://gateway.test/v1', token: 'secret-token', timeoutMs: 50 });
const charge = { reference: 'ref-1', amountCents: 3990, description: 'Society coberta' };

function reply(status: number, body: unknown) {
  const mock = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', mock);
  return mock;
}

const created = {
  id: 'payments_1',
  status: 'pending',
  amount: 39.9,
  currency: 'BRL',
  reference: 'ref-1',
  pix_code: 'SIMULATED_PIX_NOT_PAYABLE_payments_1',
};

afterEach(() => vi.unstubAllGlobals());

it('creates a Pix charge in reais with the bearer token', async () => {
  const fetchMock = reply(201, created);
  await expect(gateway.createPix(charge)).resolves.toEqual({ id: 'payments_1', pixCode: created.pix_code });

  const [url, init] = fetchMock.mock.calls[0]!;
  expect(url).toBe('https://gateway.test/v1/payments');
  expect(init.headers).toMatchObject({ authorization: 'Bearer secret-token' });
  expect(JSON.parse(init.body as string)).toMatchObject({ amount: 39.9, method: 'pix', reference: 'ref-1' });
});

it.each([
  ['a different amount', { ...created, amount: 1 }],
  ['a different reference', { ...created, reference: 'other' }],
  ['a charge that is already approved', { ...created, status: 'approved' }],
  ['no Pix code', { ...created, pix_code: undefined }],
])('rejects a reply with %s', async (_case, body) => {
  reply(201, body);
  await expect(gateway.createPix(charge)).rejects.toMatchObject({ reason: 'invalid_response' });
});

it('rejects a status that belongs to another payment', async () => {
  reply(200, { id: 'payments_2', status: 'approved' });
  await expect(gateway.getStatus('payments_1')).rejects.toMatchObject({ reason: 'invalid_response' });
});

it('reports HTTP errors without leaking the token', async () => {
  reply(401, { error: 'invalid_token' });
  const error = await gateway.getStatus('payments_1').catch((e: Error) => e);
  expect(error).toMatchObject({ reason: 'http', httpStatus: 401 });
  expect(String(error)).not.toContain('secret-token');
});

it('gives up when the gateway takes too long', async () => {
  vi.stubGlobal('fetch', (_url: string, init: RequestInit) =>
    new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason))),
  );
  await expect(gateway.getStatus('payments_1')).rejects.toMatchObject({ reason: 'timeout' });
});
