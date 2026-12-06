import { describe, expect, it } from 'vitest';
import { getRenewalPeriodStart, isCheckoutPaymentConfirmed } from '../../supabase/functions/_shared/billingPeriod';

describe('subscription usage periods', () => {
  it('uses the non-prorated renewal period, even when the invoice contains other items', () => {
    expect(getRenewalPeriodStart({ billing_reason: 'subscription_cycle', lines: { data: [
      { type: 'subscription', proration: true, period: { start: 10 } },
      { type: 'subscription', proration: false, period: { start: 1000 } },
    ] } })).toBe('1970-01-01T00:16:40.000Z');
  });
  it('does not advance the period for plan changes', () => {
    expect(getRenewalPeriodStart({ billing_reason: 'subscription_update', lines: { data: [] } })).toBeNull();
  });
  it('rejects a renewal without a usable period', () => {
    expect(() => getRenewalPeriodStart({ billing_reason: 'subscription_cycle', lines: { data: [] } })).toThrow();
  });
  it('does not activate checkout while payment is pending', () => {
    expect(isCheckoutPaymentConfirmed('unpaid')).toBe(false);
    expect(isCheckoutPaymentConfirmed('paid')).toBe(true);
    expect(isCheckoutPaymentConfirmed('no_payment_required')).toBe(true);
  });
});
