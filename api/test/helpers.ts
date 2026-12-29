import type { GatewayAction, GatewayStatus, PaymentGateway } from '../src/payments/gateway.js';
import { GatewayError } from '../src/payments/gateway.js';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://quadras:quadras@localhost:5434/quadras_test';

const RESULT: Record<GatewayAction, GatewayStatus> = {
  approve: 'approved',
  decline: 'declined',
  cancel: 'cancelled',
  expire: 'expired',
};

export class FakeGateway implements PaymentGateway {
  created: { reference: string; amountCents: number; description: string }[] = [];
  remoteStatus: GatewayStatus = 'pending';
  down = false;

  async createPix(input: { reference: string; amountCents: number; description: string }) {
    this.failWhenDown();
    this.created.push(input);
    return { id: `payments_${input.reference}`, pixCode: `PIX_${input.reference}` };
  }

  async getStatus() {
    this.failWhenDown();
    return this.remoteStatus;
  }

  async act(_id: string, action: GatewayAction) {
    this.failWhenDown();
    return RESULT[action];
  }

  private failWhenDown() {
    if (this.down) throw new GatewayError('timeout');
  }
}
