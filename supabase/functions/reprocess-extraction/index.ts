/**
 * reprocess-extraction — Re-dispara classificação/extração para um arquivo já no Drive.
 * Não altera media_files.status (sync). Requer JWT do dono do arquivo.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { checkRateLimit } from "../_shared/rateLimit.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("Não autenticado");

    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) throw new Error("Não autenticado");

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const allowed = await checkRateLimit(admin, user.id, "reprocess-extraction", 10, 60);
    if (!allowed) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Too many requests",
          message: "Limite de 10 reprocessamentos de extração por minuto atingido. Tente novamente em instantes.",
        }),
        {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json", "Retry-After": "60" },
        },
      );
    }

    const body = await req.json().catch(() => ({}));
    const mediaFileId = body.mediaFileId as string | undefined;
    if (!mediaFileId) throw new Error("mediaFileId é obrigatório");

    const { data: media, error: mediaError } = await admin
      .from("media_files")
      .select("id, user_id, status")
      .eq("id", mediaFileId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (mediaError || !media) throw new Error("Arquivo não encontrado");
    if (media.status !== "completed") {
      throw new Error("Extração só pode ser reprocessada após o upload (status completed)");
    }

    const { data: settings } = await admin
      .from("user_settings")
      .select("ai_extraction_enabled")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!settings?.ai_extraction_enabled) {
      throw new Error("Classificação inteligente não está ativada nas configurações");
    }

    const { data: planCheck, error: planError } = await admin.rpc("plan_allows_ai_extraction", {
      p_user_id: user.id,
    });
    if (planError) throw new Error("Não foi possível verificar o plano");
    const planRow = (Array.isArray(planCheck) ? planCheck[0] : planCheck) as {
      allowed?: boolean;
      reason_code?: string;
    } | undefined;
    if (!planRow?.allowed) {
      if (planRow?.reason_code === "limit_exceeded") {
        throw new Error("Limite mensal de extrações atingido");
      }
      throw new Error("Seu plano não inclui classificação inteligente");
    }

    await admin.from("media_extractions").delete().eq("media_file_id", mediaFileId);

    await admin
      .from("media_files")
      .update({
        document_category: null,
        extraction_status: "pending",
      })
      .eq("id", mediaFileId);

    const { error: invokeError } = await admin.functions.invoke("extract-media-data", {
      body: { media_file_id: mediaFileId, user_id: user.id },
    });

    if (invokeError) {
      throw new Error(invokeError.message || "Falha ao disparar extração");
    }

    return new Response(
      JSON.stringify({ success: true, message: "Reprocessamento de extração iniciado" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ success: false, message: String(err) }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 },
    );
  }
});
