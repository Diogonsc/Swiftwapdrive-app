// Swiftwapdrive — Stripe Customer Portal (cancelamento self-service, Etapa 4)
//
// Cria a sessão do portal para o customer da assinatura do usuário
// autenticado. No portal ele cancela/gerencia sozinho; os arquivos
// já salvos permanecem no Google Drive dele.
// Se o portal não estiver ativado na conta Stripe, responde
// 503 { code: "portal_not_configured" } para o front orientar —
// ativação é passo manual do dono em Stripe → Configurações →
// Faturamento → Portal do cliente.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import Stripe from "https://esm.sh/stripe@14.21.0?target=deno";
import { getCorsHeaders } from "../_shared/cors.ts";
import { checkRateLimit } from "../_shared/rateLimit.ts";
import {
  BILLING_PORTAL_RETURN_URL,
  isPortalNotConfiguredError,
} from "../_shared/billingPortal.ts";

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
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

  const supabaseAuth = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: userError } = await supabaseAuth.auth.getUser();
  if (userError || !user) return json({ error: "Unauthorized" }, 401);

  const supabaseAdmin = createClient(
    supabaseUrl,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const allowed = await checkRateLimit(
    supabaseAdmin,
    user.id,
    "create-billing-portal-session",
    5,
    60,
  );
  if (!allowed) return json({ error: "Too many requests", code: "rate_limited" }, 429);

  // Customer sempre da assinatura do próprio usuário autenticado —
  // nunca aceita customer_id vindo do corpo da requisição.
  const { data: subscription } = await supabaseAdmin
    .from("subscriptions")
    .select("stripe_customer_id")
    .eq("user_id", user.id)
    .maybeSingle();
  const customerId = subscription?.stripe_customer_id as string | null | undefined;
  if (!customerId) {
    return json({ error: "No Stripe customer for this account", code: "no_customer" }, 400);
  }

  const stripe = new Stripe(stripeSecret, {
    apiVersion: "2023-10-16",
    httpClient: Stripe.createFetchHttpClient(),
  });

  try {
    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: BILLING_PORTAL_RETURN_URL,
    });
    if (!session.url) return json({ error: "Portal session without URL" }, 500);
    return json({ url: session.url });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Stripe error";
    if (isPortalNotConfiguredError(message)) {
      console.warn("[create-billing-portal-session] portal não configurado na conta Stripe");
      return json(
        { error: "Customer portal not configured", code: "portal_not_configured" },
        503,
      );
    }
    console.error("[create-billing-portal-session] Stripe error:", message);
    return json({ error: "Stripe error", code: "stripe_error" }, 500);
  }
});
