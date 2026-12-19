// Swiftwapdrive — Etapa 5: link de pagamento Stripe da cobrança do
// cliente final (honorário), dentro do mesmo sistema. Decisão
// 2026-12-19: sistema único, Stripe para tudo, Asaas fora.
//
// IMPORTANTE (dinheiro no lugar certo): a conta Stripe da plataforma
// recebe as assinaturas do Swiftwapdrive. Honorário de um escritório
// NÃO pode cair na conta da plataforma como se fosse do escritório.
// Por isso o link só é gerado:
//   1. numa conta conectada Stripe Connect, quando o secret
//      STRIPE_BILLING_CONNECTED_ACCOUNT_ID estiver configurado
//      (onboarding Connect é passo manual no painel Stripe); ou
//   2. na conta da plataforma, SOMENTE se o secret
//      STRIPE_BILLING_ALLOW_PLATFORM_ACCOUNT=true for ligado de
//      propósito (ex.: o próprio Diogo cobrando um cliente dele).
// Sem isso, responde stripe_connect_not_configured e o painel segue
// no modo manual (Pix copia-e-cola/link informados + baixa manual).
//
// Pix via Stripe: incluído apenas com STRIPE_PIX_ENABLED=true
// (capacidade da conta); se o Stripe recusar, repete só com cartão.
// Nada é enviado ao cliente final por aqui: o profissional copia o
// link e envia do jeito dele. A baixa automática vem do webhook
// stripe-webhook (checkout.session.completed com client_charge_id).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import Stripe from "https://esm.sh/stripe@14.21.0?target=deno";
import { getCorsHeaders } from "../_shared/cors.ts";
import { checkRateLimit } from "../_shared/rateLimit.ts";

Deno.serve(async (req: Request) => {
  const corsHeaders = getCorsHeaders(req);
  const json = (payload: unknown, status = 200) =>
    new Response(JSON.stringify(payload), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const stripeSecret = Deno.env.get("STRIPE_SECRET_KEY");
  if (!stripeSecret) return json({ error: "STRIPE_SECRET_KEY not configured" }, 500);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

  let body: { chargeId?: string };
  try {
    body = (await req.json()) as { chargeId?: string };
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }
  if (!body.chargeId) return json({ error: "Missing chargeId" }, 400);

  const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: userError } = await supabaseAuth.auth.getUser();
  if (userError || !user) return json({ error: "Invalid user" }, 401);

  const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const allowed = await checkRateLimit(admin, user.id, "create-client-charge-link", 10, 60);
  if (!allowed) return json({ error: "Too many requests" }, 429);

  const { data: settings } = await admin
    .from("user_settings")
    .select("pacote_escritorio_enabled")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!settings?.pacote_escritorio_enabled) {
    return json({ error: "Pacote escritório desligado", code: "flag_off" }, 403);
  }

  const { data: charge } = await admin
    .from("client_charges")
    .select("id, user_id, client_name, description, amount_cents, due_date, status")
    .eq("id", body.chargeId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!charge) return json({ error: "Cobrança não encontrada" }, 404);
  if (charge.status !== "pending") {
    return json({ error: "Cobrança não está pendente", code: "not_pending" }, 409);
  }

  const connectedAccountId = Deno.env.get("STRIPE_BILLING_CONNECTED_ACCOUNT_ID")?.trim();
  const allowPlatform = Deno.env.get("STRIPE_BILLING_ALLOW_PLATFORM_ACCOUNT") === "true";
  if (!connectedAccountId && !allowPlatform) {
    return json({
      error: "Stripe Connect não configurado para cobranças de clientes",
      code: "stripe_connect_not_configured",
    }, 409);
  }

  const stripe = new Stripe(stripeSecret, {
    apiVersion: "2023-10-16",
    httpClient: Stripe.createFetchHttpClient(),
  });
  const requestOptions = connectedAccountId
    ? { stripeAccount: connectedAccountId }
    : undefined;

  const pixEnabled = Deno.env.get("STRIPE_PIX_ENABLED") === "true";
  const baseParams: Stripe.Checkout.SessionCreateParams = {
    mode: "payment",
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "brl",
        unit_amount: charge.amount_cents,
        product_data: {
          name: charge.description,
          description: `Cliente: ${charge.client_name} · Vencimento: ${charge.due_date}`,
        },
      },
    }],
    success_url: "https://www.swiftwapdrive.com/clients?charge=paid",
    cancel_url: "https://www.swiftwapdrive.com/clients?charge=canceled",
    client_reference_id: charge.id,
    metadata: {
      client_charge_id: charge.id,
      supabase_user_id: user.id,
      kind: "client_charge",
    },
    payment_intent_data: {
      metadata: {
        client_charge_id: charge.id,
        supabase_user_id: user.id,
        kind: "client_charge",
      },
    },
  };

  try {
    let session: Stripe.Checkout.Session;
    let pixIncluded = false;
    try {
      session = await stripe.checkout.sessions.create({
        ...baseParams,
        payment_method_types: pixEnabled ? ["card", "pix"] : ["card"],
      }, requestOptions);
      pixIncluded = pixEnabled;
    } catch (e) {
      const message = e instanceof Error ? e.message : "";
      if (!pixEnabled || !/pix/i.test(message)) throw e;
      // Conta sem capacidade Pix: repete só com cartão, sem quebrar.
      console.warn("[create-client-charge-link] Pix recusado, repetindo só cartão:", message);
      session = await stripe.checkout.sessions.create({
        ...baseParams,
        payment_method_types: ["card"],
      }, requestOptions);
    }
    if (!session.url) return json({ error: "Checkout session without URL" }, 500);

    const { error: updateError } = await admin
      .from("client_charges")
      .update({
        payment_link: session.url,
        stripe_checkout_session_id: session.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", charge.id)
      .eq("user_id", user.id);
    if (updateError) throw new Error("Failed to save Stripe link");

    return json({ url: session.url, pixIncluded, connectedAccount: Boolean(connectedAccountId) });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Stripe error";
    return json({ error: message }, 500);
  }
});
