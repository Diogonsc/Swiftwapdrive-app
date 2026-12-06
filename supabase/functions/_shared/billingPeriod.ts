type InvoicePeriod = {
  billing_reason?: string | null;
  lines: { data: Array<{ type?: string; proration?: boolean; period?: { start?: number } }> };
};

/** Only a paid subscription renewal advances the usage counter's period. */
export function getRenewalPeriodStart(invoice: InvoicePeriod): string | null {
  if (invoice.billing_reason !== 'subscription_cycle') return null;
  const cycleLine = invoice.lines.data.find((line) => line.type === 'subscription' && !line.proration);
  if (!cycleLine?.period?.start) throw new Error('Invoice has no subscription billing period');
  return new Date(cycleLine.period.start * 1000).toISOString();
}

export function isCheckoutPaymentConfirmed(status: string | null | undefined): boolean {
  return status === 'paid' || status === 'no_payment_required';
}
