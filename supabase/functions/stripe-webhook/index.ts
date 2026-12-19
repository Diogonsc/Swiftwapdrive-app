// SwiftWapDrive — Webhooks Stripe (assinatura / checkout)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import Stripe from 'https://esm.sh/stripe@14.21.0?target=deno'
import { getCorsHeaders } from '../_shared/cors.ts'
import { getRenewalPeriodStart, isCheckoutPaymentConfirmed } from '../_shared/billingPeriod.ts'
import {
  FREE_PLAN_REVERT,
  mapStripeSubscriptionStatus,
  shouldRevertToFreePlan,
  stripeTimestampToIso,
} from '../_shared/trial.ts'

const PRICE_TO_PLAN: Record<
  string,
  {
    plan: string
    plan_name: string
    plan_price: number
    monthly_file_limit: number
    monthly_extraction_limit: number
  }
> = {
  price_1TowAG2336EUtQc3XOUqbXYo: {
    plan: 'starter',
    plan_name: 'Starter',
    plan_price: 5900,
    monthly_file_limit: 80,
    monthly_extraction_limit: 0,
  },
  price_1TowAo2336EUtQc3Jo0m1Ljj: {
    plan: 'professional',
    plan_name: 'Profissional',
    plan_price: 9700,
    monthly_file_limit: 200,
    monthly_extraction_limit: 120,
  },
  price_1TowBP2336EUtQc3vXH7GFWz: {
    plan: 'scale',
    plan_name: 'Scale',
    plan_price: 24700,
    monthly_file_limit: 600,
    monthly_extraction_limit: 350,
  },
}

/** Eventos Stripe tratados por este webhook (configurar os mesmos no Dashboard) */
const HANDLED_STRIPE_EVENTS = [
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'invoice.paid',
  'customer.subscription.updated',
  'customer.subscription.deleted',
] as const

Deno.serve(async (req: Request) => {
  const corsHeaders = getCorsHeaders(req)
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const stripeSecret = Deno.env.get('STRIPE_SECRET_KEY')
  const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET')
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

  if (!stripeSecret || !webhookSecret || !supabaseUrl || !supabaseServiceKey) {
    return new Response(JSON.stringify({ error: 'Server misconfiguration' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const stripe = new Stripe(stripeSecret, {
    apiVersion: '2023-10-16',
    httpClient: Stripe.createFetchHttpClient(),
  })

  const signature = req.headers.get('stripe-signature')
  if (!signature) {
    return new Response(JSON.stringify({ error: 'Missing stripe-signature' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const body = await req.text()

  let event: Stripe.Event
  try {
    event = await stripe.webhooks.constructEventAsync(body, signature, webhookSecret)
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid signature'
    return new Response(JSON.stringify({ error: msg }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey)

  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const session = event.data.object as Stripe.Checkout.Session
    if (!isCheckoutPaymentConfirmed(session.payment_status)) {
      return new Response(JSON.stringify({ received: true }), {
        status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    // Etapa 5: cobrança de honorário do cliente final (sistema único,
    // Stripe para tudo). Baixa automática idempotente: só sai de
    // pending uma vez; evento repetido não muda nada.
    const clientChargeId = session.metadata?.client_charge_id
    if (session.metadata?.kind === 'client_charge' && clientChargeId) {
      const { error: chargeError } = await supabase
        .from('client_charges')
        .update({
          status: 'paid',
          paid_at: new Date().toISOString(),
          paid_source: 'stripe_webhook',
          stripe_checkout_session_id: session.id,
          stripe_payment_intent_id:
            typeof session.payment_intent === 'string' ? session.payment_intent : null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', clientChargeId)
        .eq('status', 'pending')
      if (chargeError) {
        console.error('client_charges baixa automática error', chargeError)
        return new Response(JSON.stringify({ error: 'Charge update failed' }), {
          status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({ received: true }), {
        status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseUserId = session.metadata?.supabase_user_id

    if (!supabaseUserId) {
      console.error('checkout.session.completed: missing supabase_user_id in metadata')
      return new Response(JSON.stringify({ received: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const lineItems = await stripe.checkout.sessions.listLineItems(session.id, { limit: 5 })
    const rawPrice = lineItems.data[0]?.price
    const priceId = typeof rawPrice === 'string' ? rawPrice : rawPrice?.id

    if (!priceId) {
      console.error('checkout.session.completed: could not resolve price id', session.id)
      return new Response(JSON.stringify({ received: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const planData = PRICE_TO_PLAN[priceId]
    if (!planData) {
      console.error('checkout.session.completed: unknown price', priceId)
      return new Response(JSON.stringify({ received: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Buscar a subscription no Stripe ANTES do upsert: no checkout com
    // teste grátis o status é `trialing` (não `active`) e o pagamento
    // só acontece após os 7 dias. O status antigo fixo em 'active'
    // marcaria o teste como pago desde o primeiro dia.
    // Para checkout com teste, o payment_status da sessão é 'paid'
    // (nada a cobrar agora) e este handler já foi aceito acima.
    let stripeSubscription: Stripe.Subscription | null = null
    if (session.subscription) {
      stripeSubscription = await stripe.subscriptions.retrieve(
        session.subscription as string,
      )
    }
    const mapped = mapStripeSubscriptionStatus(stripeSubscription?.status ?? 'active')
    const isTrialing = stripeSubscription?.status === 'trialing'

    const { error: upsertError } = await supabase.from('subscriptions').upsert(
      {
        user_id: supabaseUserId,
        plan: planData.plan,
        plan_name: planData.plan_name,
        plan_price: planData.plan_price,
        monthly_file_limit: planData.monthly_file_limit,
        monthly_extraction_limit: planData.monthly_extraction_limit,
        overage_enabled: true,
        status: mapped.status,
        payment_status: mapped.status,
        is_active: mapped.isActive,
        // O teste só é consumido quando o checkout é concluído — abandonar
        // o checkout não gasta os 7 dias grátis.
        ...(isTrialing
          ? {
              trial_used: true,
              trial_started_at: stripeTimestampToIso(stripeSubscription?.trial_start),
              trial_ends_at: stripeTimestampToIso(stripeSubscription?.trial_end),
            }
          : {}),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    )

    if (upsertError) {
      console.error('subscriptions upsert error', upsertError)
      return new Response(JSON.stringify({ error: 'Upsert failed' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Salvar IDs do ciclo e item de excedente (subscription já buscada acima)
    if (stripeSubscription) {
      const overagePriceId = Deno.env.get('STRIPE_OVERAGE_PRICE_ID') ?? ''
      const overageItem = stripeSubscription.items.data.find(
        (item: { price: { id: string } }) => item.price.id === overagePriceId
      )
      const { error: stripeDetailsError } = await supabase.from('subscriptions').update({
        stripe_subscription_id: stripeSubscription.id,
        stripe_customer_id: stripeSubscription.customer as string,
        overage_subscription_item_id: overageItem?.id ?? null,
        overage_price_id: overagePriceId || null,
        current_period_start: new Date(stripeSubscription.current_period_start * 1000).toISOString(),
        current_period_end: new Date(stripeSubscription.current_period_end * 1000).toISOString(),
      }).eq('user_id', supabaseUserId)
      if (stripeDetailsError) throw new Error('Failed to save Stripe subscription details')
      const { error: initialPeriodError } = await supabase.from('subscriptions').update({
        usage_period_start: new Date(stripeSubscription.current_period_start * 1000).toISOString(),
      }).eq('user_id', supabaseUserId).is('usage_period_start', null)
      if (initialPeriodError) throw new Error('Failed to initialize usage period')
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  if (event.type === 'invoice.paid') {
    const invoice = event.data.object as Stripe.Invoice
    const subscriptionId = invoice.subscription as string | null

    if (!subscriptionId) {
      return new Response(JSON.stringify({ received: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Upgrades and other mid-cycle invoices must not reset usage.
    const periodStart = getRenewalPeriodStart(invoice)
    if (!periodStart) {
      return new Response(JSON.stringify({ received: true }), {
        status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Buscar novo período da subscription
    const stripeSubscription = await stripe.subscriptions.retrieve(subscriptionId)

    // Resetar contador e atualizar período
    const { error: resetError } = await supabase
      .from('subscriptions')
      .update({
        files_used_current_month: 0,
        extractions_used_current_month: 0,
        usage_period_start: periodStart,
        current_period_start: new Date(stripeSubscription.current_period_start * 1000).toISOString(),
        current_period_end: new Date(stripeSubscription.current_period_end * 1000).toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('stripe_subscription_id', subscriptionId)
      .or(`usage_period_start.is.null,usage_period_start.lt.${periodStart}`)

    if (resetError) {
      console.error('invoice.paid: erro ao resetar contador:', resetError)
      return new Response(JSON.stringify({ error: 'Failed to update billing period' }), {
        status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
  }

  if (event.type === 'customer.subscription.updated') {
    const sub = event.data.object as Stripe.Subscription
    const overagePriceId = Deno.env.get('STRIPE_OVERAGE_PRICE_ID') ?? ''
    const overageItem = sub.items.data.find((item: { price: { id: string } }) => item.price.id === overagePriceId)
    const mapped = mapStripeSubscriptionStatus(sub.status)
    // Fim do teste sem pagamento (cancelado, sem pagamento ou expirado):
    // volta para o plano free (limite 0, sem excedente). Sem isso, o
    // `process-media` continuaria processando com o limite do plano pago,
    // porque ele lê o limite da linha — e o teste não teria fim.
    // `past_due`/`incomplete` NÃO revertem: o Stripe ainda tenta cobrar.
    const revertToFree = shouldRevertToFreePlan(sub.status)

    const { error: updateError } = await supabase
      .from('subscriptions')
      .update({
        status: mapped.status,
        payment_status: sub.status,
        is_active: mapped.isActive,
        current_period_start: new Date(sub.current_period_start * 1000).toISOString(),
        current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
        overage_subscription_item_id: overageItem?.id ?? null,
        // Só atualiza o fim do teste quando o Stripe informa um — fora
        // do teste o campo é null e não pode apagar o histórico.
        ...(sub.trial_end
          ? { trial_ends_at: stripeTimestampToIso(sub.trial_end) }
          : {}),
        ...(revertToFree ? FREE_PLAN_REVERT : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('stripe_subscription_id', sub.id)
    if (updateError) throw new Error('Failed to update Stripe subscription')
  }

  if (event.type === 'customer.subscription.deleted') {
    const sub = event.data.object as Stripe.Subscription

    const { error: deleteError } = await supabase
      .from('subscriptions')
      .update({
        status: 'canceled',
        payment_status: 'canceled',
        is_active: false,
        manually_disabled: false,
        // Assinatura encerrada (inclui teste cancelado): volta ao plano
        // free para o processamento parar — ver comentário acima.
        ...FREE_PLAN_REVERT,
        updated_at: new Date().toISOString(),
      })
      .eq('stripe_subscription_id', sub.id)
    if (deleteError) throw new Error('Failed to cancel Stripe subscription')
  }

  // Demais eventos (não listados em HANDLED_STRIPE_EVENTS): acknowledge
  return new Response(JSON.stringify({ received: true }), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
})
