export type GatewayStatus = 'pending' | 'approved' | 'declined' | 'cancelled' | 'expired';

export type GatewayAction = 'approve' | 'decline' | 'cancel' | 'expire';

export interface GatewayCharge {
  id: string;
  pixCode: string;
}

/** What the store needs from a payment provider. Swapping providers means writing another one of these. */
export interface PaymentGateway {
  createPix(input: { reference: string; amountCents: number; description: string }): Promise<GatewayCharge>;
  getStatus(id: string): Promise<GatewayStatus>;
  act(id: string, action: GatewayAction): Promise<GatewayStatus>;
}

export class GatewayError extends Error {
  constructor(
    readonly reason: 'timeout' | 'network' | 'http' | 'invalid_response',
    readonly httpStatus?: number,
  ) {
    super(`Payment gateway error: ${reason}${httpStatus ? ` (${httpStatus})` : ''}`);
  }
}
