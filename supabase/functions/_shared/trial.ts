// SwiftWapDrive — regras do teste grátis (puro, sem I/O).
//
// Etapa 4 (2026-12-19): trial de 14 dias SEM cartão, como recomenda
// o plano de produto — menos atrito para o nicho, ativação acompanhada.
// Sem forma de pagamento ao fim do teste, o Stripe cancela a
// assinatura (missing_payment_method: 'cancel') e o webhook reverte
// para o plano free, como já acontece no cancelamento.
//
// Usado por `create-checkout-session` (elegibilidade) e por
// `stripe-webhook` (mapeamento de status e reversão para o plano free).
// Manter a lógica aqui — e não duplicada nas functions — para que os
// testes em `src/test/trial.test.ts` cubram o fluxo inteiro.

export const TRIAL_DAYS = 14

/**
 * Opções de checkout do trial sem cartão. `collectCard` volta ao
 * comportamento antigo (cartão na entrada) — usado como fallback se
 * o Stripe recusar `payment_method_collection: 'if_required'` na
 * combinação com o preço medido de excedente, para nunca quebrar o
 * checkout de quem está assinando.
 */
export function trialCheckoutOptions(args: {
  eligible: boolean
  trialDays?: number
  collectCard?: boolean
}): {
  payment_method_collection?: 'if_required' | 'always'
  subscription_data?: {
    trial_period_days: number
    trial_settings: { end_behavior: { missing_payment_method: 'cancel' } }
  }
} {
  if (!args.eligible) return {}
  const days = args.trialDays && args.trialDays > 0 ? Math.floor(args.trialDays) : TRIAL_DAYS
  return {
    payment_method_collection: args.collectCard ? 'always' : 'if_required',
    subscription_data: {
      trial_period_days: days,
      trial_settings: { end_behavior: { missing_payment_method: 'cancel' } },
    },
  }
}

/** true se vale repetir a criação da sessão coletando o cartão. */
export function shouldRetryTrialCheckoutWithCard(message: string | null | undefined): boolean {
  if (!message) return false
  return /payment_method_collection|payment method.*(required|collection)|missing.*payment/i.test(message)
}

export type TrialSubscriptionRow = {
  trial_used?: boolean | null
  stripe_subscription_id?: string | null
} | null

/**
 * Um teste por usuário: só ganha os 14 dias grátis quem nunca usou um
 * teste e nunca teve uma assinatura no Stripe. Cancelou durante o teste
 * e quer assinar de novo? Vai direto para a cobrança, sem novo teste.
 */
export function isTrialEligible(sub: TrialSubscriptionRow): boolean {
  if (!sub) return true
  if (sub.trial_used) return false
  if (sub.stripe_subscription_id) return false
  return true
}

export type MappedSubscriptionStatus = {
  status: string
  isActive: boolean
}

/**
 * O Stripe usa `trialing` durante o teste. No banco, o status é
 * preservado (`trialing`) e o usuário segue com acesso total — o
 * `is_active` cobre `active` e `trialing`. Qualquer outro status
 * desativa o acesso pago.
 */
export function mapStripeSubscriptionStatus(stripeStatus: string): MappedSubscriptionStatus {
  const isActive = stripeStatus === 'active' || stripeStatus === 'trialing'
  return { status: stripeStatus, isActive }
}

/** Status em que o plano pago deixa de valer e volta para o plano free. */
const FREE_REVERT_STATUSES = new Set(['canceled', 'unpaid', 'incomplete_expired'])

export function shouldRevertToFreePlan(stripeStatus: string): boolean {
  return FREE_REVERT_STATUSES.has(stripeStatus)
}

/** Campos aplicados quando o plano pago deixa de valer. */
export const FREE_PLAN_REVERT = {
  plan: 'free',
  plan_name: 'Gratuito',
  plan_price: 0,
  monthly_file_limit: 0,
  monthly_extraction_limit: 0,
  overage_enabled: false,
} as const

/**
 * Dias restantes do teste (arredondado para cima, mínimo 0).
 * Retorna null quando não há fim de teste registrado.
 */
export function trialDaysRemaining(
  trialEndsAt: string | null | undefined,
  now: Date = new Date(),
): number | null {
  if (!trialEndsAt) return null
  const end = new Date(trialEndsAt).getTime()
  if (Number.isNaN(end)) return null
  const diffMs = end - now.getTime()
  if (diffMs <= 0) return 0
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24))
}

/** Converte timestamp Unix (segundos, formato Stripe) para ISO. */
export function stripeTimestampToIso(value: number | null | undefined): string | null {
  if (value === null || value === undefined) return null
  return new Date(value * 1000).toISOString()
}
