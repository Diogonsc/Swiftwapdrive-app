// SwiftWapDrive — Stripe Checkout Session (assinatura)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import Stripe from 'https://esm.sh/stripe@14.21.0?target=deno'
import { getCorsHeaders } from '../_shared/cors.ts'
import { checkRateLimit } from '../_shared/rateLimit.ts'
import { TRIAL_DAYS, isTrialEligible } from '../_shared/trial.ts'

const ALLOWED_PRICE_IDS = [
  'price_1TowAG2336EUtQc3XOUqbXYo',
  'price_1TowAo2336EUtQc3Jo0m1Ljj',
  'price_1TowBP2336EUtQc3vXH7GFWz',
] as const

interface CheckoutBody {
  priceId?: string
  userId?: string
  email?: string
}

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
  if (!stripeSecret) {
    return new Response(JSON.stringify({ error: 'STRIPE_SECRET_KEY not configured' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!

  const authHeader = req.headers.get('Authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  let body: CheckoutBody
  try {
    body = (await req.json()) as CheckoutBody
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON body' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const { priceId, userId, email } = body
  if (!priceId || !userId || !email) {
    return new Response(JSON.stringify({ error: 'Missing priceId, userId or email' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  if (!ALLOWED_PRICE_IDS.includes(priceId as (typeof ALLOWED_PRICE_IDS)[number])) {
    return new Response(JSON.stringify({ error: 'Invalid priceId' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  })

  const {
    data: { user },
    error: userError,
  } = await supabaseAuth.auth.getUser()

  if (userError || !user || user.id !== userId) {
    return new Response(JSON.stringify({ error: 'Invalid or mismatched user' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const supabaseAdmin = createClient(
    supabaseUrl,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )
  const allowed = await checkRateLimit(supabaseAdmin, user.id, 'create-checkout-session', 5, 60)
  if (!allowed) {
    return new Response(
      JSON.stringify({
        error: 'Too many requests',
        message: 'Limite de 5 tentativas de checkout por minuto atingido. Tente novamente em instantes.',
      }),
      {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Retry-After': '60' },
      },
    )
  }

  if (user.email && email && user.email.toLowerCase() !== email.toLowerCase()) {
    return new Response(JSON.stringify({ error: 'Email does not match authenticated user' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const stripe = new Stripe(stripeSecret, {
    apiVersion: '2023-10-16',
    httpClient: Stripe.createFetchHttpClient(),
  })

  // Teste grátis de 7 dias: só para quem nunca teve assinatura no Stripe
  // e nunca usou um teste. Quem já testou/cancelou vai direto à cobrança.
  // O consumo do teste é marcado no webhook (checkout.session.completed),
  // então abandonar o checkout não gasta o teste.
  const { data: existingSub } = await supabaseAdmin
    .from('subscriptions')
    .select('trial_used, stripe_subscription_id')
    .eq('user_id', userId)
    .maybeSingle()
  const trialEligible = isTrialEligible(existingSub ?? null)

  try {
    const overagePriceId = Deno.env.get('STRIPE_OVERAGE_PRICE_ID')
    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
      { price: priceId, quantity: 1 },
    ]
    if (overagePriceId) {
      lineItems.push({ price: overagePriceId })
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: lineItems,
      customer_email: email,
      client_reference_id: userId,
      success_url: 'https://www.swiftwapdrive.com/dashboard?checkout=success',
      cancel_url: 'https://www.swiftwapdrive.com/signup?canceled=true',
      metadata: { supabase_user_id: userId },
      // Com teste, o Stripe coleta o cartão no checkout mas só cobra
      // após os 7 dias. Sem teste, a cobrança é imediata como antes.
      ...(trialEligible
        ? { subscription_data: { trial_period_days: TRIAL_DAYS } }
        : {}),
    })

    if (!session.url) {
      return new Response(JSON.stringify({ error: 'Checkout session without URL' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    return new Response(JSON.stringify({ url: session.url, trial: trialEligible }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Stripe error'
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
