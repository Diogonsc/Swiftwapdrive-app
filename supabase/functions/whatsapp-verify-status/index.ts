// =====================================================
// SwiftwapdriveSync - Verify WhatsApp Status
// =====================================================
// - Valida JWT do usuário
// - Usa credenciais salvas (connection)
// - Verifica status real na API Meta
// - Atualiza whatsapp_status corretamente
// =====================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req: Request) => {
  // =========================
  // CORS
  // =========================
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    // =========================
    // Authorization
    // =========================
    const authHeader = req.headers.get("Authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return json({ success: false, error: "Não autorizado" }, 401);
    }

    const jwt = authHeader.replace("Bearer ", "").trim();

    // =========================
    // Supabase clients
    // =========================
    const supabaseAuth = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
    );

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // =========================
    // Validate session
    // =========================
    const {
      data: { user },
      error: authError,
    } = await supabaseAuth.auth.getUser(jwt);

    if (authError || !user) {
      return json(
        { success: false, error: "Sessão inválida. Faça login novamente." },
        401,
      );
    }

    const { data: connectionData } = await supabaseAdmin
      .from("whatsapp_connections")
      .select("id, meta_phone_number_id, meta_access_token")
      .eq("user_id", user.id)
      .in("status", ["connected", "pending"])
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    const phoneNumberId = connectionData?.meta_phone_number_id as string | null
    const accessToken = (
      (connectionData?.meta_access_token as string | null)?.trim() ||
      Deno.env.get("META_ACCESS_TOKEN") ||
      ""
    )

    if (!phoneNumberId || !accessToken) {
      return json(
        {
          success: false,
          error: "WhatsApp não configurado. Configure nas Configurações.",
        },
        400,
      );
    }

    const res = await fetch(
      `https://graph.facebook.com/v21.0/${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating,status`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      await supabaseAdmin
        .from("whatsapp_connections")
        .update({ status: "disconnected" })
        .eq("id", connectionData?.id);

      return json(
        {
          success: false,
          error: data?.error?.message || "Token Meta inválido. Reconecte o WhatsApp.",
        },
        400,
      );
    }

    await supabaseAdmin
      .from("whatsapp_connections")
      .update({
        status: "connected",
        connected_at: new Date().toISOString(),
      })
      .eq("id", connectionData?.id);

    return json({
      success: true,
      display_phone_number: data.display_phone_number,
      verified_name: data.verified_name,
      quality_rating: data.quality_rating,
      status: data.status,
    })
  } catch (e) {
    console.error("whatsapp-verify-status error:", e);

    return json(
      { success: false, error: (e as Error).message || "Erro interno" },
      500,
    );
  }
});

// =========================
// Helpers
// =========================
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
