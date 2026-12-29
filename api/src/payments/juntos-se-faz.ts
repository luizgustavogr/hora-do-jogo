import { z } from 'zod';
import { GatewayError, type GatewayAction, type GatewayStatus, type PaymentGateway } from './gateway.js';

const resource = z.object({
  id: z.string().min(1),
  status: z.enum(['pending', 'approved', 'declined', 'cancelled', 'expired']),
});

const createdPix = resource.extend({
  status: z.literal('pending'),
  amount: z.number(),
  currency: z.literal('BRL'),
  reference: z.string(),
  pix_code: z.string().min(1),
});

const ACTION_RESULT: Record<GatewayAction, GatewayStatus> = {
  approve: 'approved',
  decline: 'declined',
  cancel: 'cancelled',
  expire: 'expired',
};

interface Options {
  baseUrl: string;
  token: string;
  timeoutMs: number;
}

export class JuntosSeFazGateway implements PaymentGateway {
  constructor(private readonly options: Options) {}

  async createPix(input: { reference: string; amountCents: number; description: string }) {
    const payment = await this.request('POST', '/payments', createdPix, {
      amount: input.amountCents / 100,
      currency: 'BRL',
      method: 'pix',
      reference: input.reference,
      description: input.description,
    });
    const sameCharge =
      Math.round(payment.amount * 100) === input.amountCents && payment.reference === input.reference;
    if (!sameCharge) throw new GatewayError('invalid_response');
    return { id: payment.id, pixCode: payment.pix_code };
  }

  async getStatus(id: string) {
    const payment = await this.request('GET', `/payments/${encodeURIComponent(id)}`, resource);
    if (payment.id !== id) throw new GatewayError('invalid_response');
    return payment.status;
  }

  async act(id: string, action: GatewayAction) {
    const payment = await this.request('POST', `/payments/${encodeURIComponent(id)}/${action}`, resource, {});
    if (payment.id !== id || payment.status !== ACTION_RESULT[action]) throw new GatewayError('invalid_response');
    return payment.status;
  }

  private async request<T>(method: string, path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
    let response: Response;
    let payload: unknown;
    try {
      response = await fetch(this.options.baseUrl + path, {
        method,
        headers: { authorization: `Bearer ${this.options.token}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        // The token must never follow a redirect to another host.
        redirect: 'error',
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
      payload = await response.json().catch(() => undefined);
    } catch (error) {
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      throw new GatewayError(timedOut ? 'timeout' : 'network');
    }
    if (!response.ok) throw new GatewayError('http', response.status);
    const parsed = schema.safeParse(payload);
    if (!parsed.success) throw new GatewayError('invalid_response');
    return parsed.data;
  }
}
