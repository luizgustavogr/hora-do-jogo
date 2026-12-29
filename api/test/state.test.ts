import { expect, it } from 'vitest';
import { canTransition, type PaymentStatus } from '../src/payments/state.js';

it('only approves a payment that is waiting for the buyer', () => {
  const all: PaymentStatus[] = ['creating', 'pending', 'approved', 'declined', 'cancelled', 'expired', 'failed'];
  expect(all.filter((from) => canTransition(from, 'approved'))).toEqual(['pending']);
});

it('never leaves a final status', () => {
  for (const final of ['approved', 'declined', 'cancelled', 'expired', 'failed'] as const) {
    expect(canTransition(final, 'pending')).toBe(false);
    expect(canTransition(final, 'cancelled')).toBe(false);
  }
});
