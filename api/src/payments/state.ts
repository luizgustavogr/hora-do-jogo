export type PaymentStatus =
  | 'creating'
  | 'pending'
  | 'approved'
  | 'declined'
  | 'cancelled'
  | 'expired'
  | 'failed';

const NEXT: Record<PaymentStatus, readonly PaymentStatus[]> = {
  creating: ['pending', 'failed'],
  pending: ['approved', 'declined', 'cancelled', 'expired'],
  approved: [],
  declined: [],
  cancelled: [],
  expired: [],
  failed: [],
};

export const canTransition = (from: PaymentStatus, to: PaymentStatus) => NEXT[from].includes(to);
