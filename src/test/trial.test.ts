import { describe, expect, it } from 'vitest';
import {
  FREE_PLAN_REVERT,
  TRIAL_DAYS,
  shouldRetryTrialCheckoutWithCard,
  trialCheckoutOptions,
  isTrialEligible,
  mapStripeSubscriptionStatus,
  shouldRevertToFreePlan,
  stripeTimestampToIso,
  trialDaysRemaining,
} from '../../supabase/functions/_shared/trial';

describe('teste grátis de 14 dias sem cartão (Etapa 4)', () => {
  it('dura 14 dias', () => {
    expect(TRIAL_DAYS).toBe(14);
  });

  it('checkout do trial não coleta cartão e cancela sem pagamento no fim', () => {
    const options = trialCheckoutOptions({ eligible: true });
    expect(options.payment_method_collection).toBe('if_required');
    expect(options.subscription_data?.trial_period_days).toBe(14);
    expect(options.subscription_data?.trial_settings.end_behavior.missing_payment_method)
      .toBe('cancel');
  });

  it('sem elegibilidade não há trial; fallback coleta cartão mantendo os dias', () => {
    expect(trialCheckoutOptions({ eligible: false })).toEqual({});
    const fallback = trialCheckoutOptions({ eligible: true, collectCard: true });
    expect(fallback.payment_method_collection).toBe('always');
    expect(fallback.subscription_data?.trial_period_days).toBe(14);
    expect(shouldRetryTrialCheckoutWithCard('payment_method_collection is not allowed')).toBe(true);
    expect(shouldRetryTrialCheckoutWithCard('card declined')).toBe(false);
  });

  it('libera o teste para usuário novo, sem assinatura anterior', () => {
    expect(isTrialEligible(null)).toBe(true);
    expect(isTrialEligible({ trial_used: false, stripe_subscription_id: null })).toBe(true);
  });

  it('nega segundo teste para quem já usou o teste', () => {
    expect(isTrialEligible({ trial_used: true, stripe_subscription_id: null })).toBe(false);
  });

  it('nega teste para quem já teve assinatura no Stripe, mesmo sem trial_used', () => {
    expect(
      isTrialEligible({ trial_used: false, stripe_subscription_id: 'sub_123' }),
    ).toBe(false);
  });

  it('mantém acesso total durante o teste (trialing) e após o pagamento (active)', () => {
    expect(mapStripeSubscriptionStatus('trialing')).toEqual({ status: 'trialing', isActive: true });
    expect(mapStripeSubscriptionStatus('active')).toEqual({ status: 'active', isActive: true });
  });

  it('desativa o acesso pago quando a assinatura deixa de valer', () => {
    expect(mapStripeSubscriptionStatus('past_due').isActive).toBe(false);
    expect(mapStripeSubscriptionStatus('canceled').isActive).toBe(false);
    expect(mapStripeSubscriptionStatus('unpaid').isActive).toBe(false);
  });

  it('reverte para o plano free quando o teste termina sem pagamento', () => {
    expect(shouldRevertToFreePlan('canceled')).toBe(true);
    expect(shouldRevertToFreePlan('unpaid')).toBe(true);
    expect(shouldRevertToFreePlan('incomplete_expired')).toBe(true);
    // past_due/incomplete: o Stripe ainda tenta cobrar — não reverte ainda.
    expect(shouldRevertToFreePlan('past_due')).toBe(false);
    expect(shouldRevertToFreePlan('incomplete')).toBe(false);
    expect(shouldRevertToFreePlan('trialing')).toBe(false);
    expect(shouldRevertToFreePlan('active')).toBe(false);
  });

  it('a reversão para o free zera o limite e desliga o excedente', () => {
    expect(FREE_PLAN_REVERT.plan).toBe('free');
    expect(FREE_PLAN_REVERT.monthly_file_limit).toBe(0);
    expect(FREE_PLAN_REVERT.overage_enabled).toBe(false);
  });

  it('calcula os dias restantes do teste', () => {
    const now = new Date('2026-12-07T12:00:00.000Z');
    // Termina em 3 dias e meio -> 4 dias restantes (arredonda para cima).
    expect(trialDaysRemaining('2026-12-11T00:00:00.000Z', now)).toBe(4);
    // Já terminou -> 0.
    expect(trialDaysRemaining('2026-12-07T11:00:00.000Z', now)).toBe(0);
    // Sem fim de teste registrado -> null.
    expect(trialDaysRemaining(null, now)).toBeNull();
    expect(trialDaysRemaining(undefined, now)).toBeNull();
  });

  it('converte timestamp Unix do Stripe para ISO', () => {
    expect(stripeTimestampToIso(0)).toBe('1970-01-01T00:00:00.000Z');
    expect(stripeTimestampToIso(null)).toBeNull();
    expect(stripeTimestampToIso(undefined)).toBeNull();
  });
});
