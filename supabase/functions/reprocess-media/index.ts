import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { checkRateLimit } from "../_shared/rateLimit.ts";
import { invokeProcessMedia } from "../_shared/invokeProcessMedia.ts";

/* =========================
   ENV
========================= */
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  // ── Auth ──────────────────────────────────────────────────────────
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const userClient = createClient(
    SUPABASE_URL,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } }
  );
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  // ─────────────────────────────────────────────────────────────────

  const allowed = await checkRateLimit(supabase, user.id, "reprocess-media", 10, 60);
  if (!allowed) {
    return new Response(
      JSON.stringify({
        success: false,
        error: "Too many requests",
        message: "Limite de 10 reprocessamentos por minuto atingido. Tente novamente em instantes.",
      }),
      {
        status: 429,
        headers: { ...corsHeaders, "Content-Type": "application/json", "Retry-After": "60" },
      },
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const mediaFileId = body.mediaFileId as string | undefined;
    if (!mediaFileId) throw new Error("mediaFileId é obrigatório");

    const { data: media, error: fetchError } = await supabase
      .from("media_files")
      .select("id, user_id, status, last_attempt_at")
      .eq("id", mediaFileId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchError || !media) throw new Error("Arquivo não encontrado");

    const lastAttemptTs = media.last_attempt_at ? new Date(media.last_attempt_at).getTime() : 0;
    const processingStaleMs = 5 * 60 * 1000;
    const isStaleProcessing =
      media.status === "processing" && lastAttemptTs > 0 && Date.now() - lastAttemptTs > processingStaleMs;

    if (media.status === "completed") {
      return new Response(JSON.stringify({ success: true, message: "Arquivo já foi salvo no Google Drive" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (media.status === "skipped") {
      return new Response(
        JSON.stringify({
          success: false,
          message:
            "Arquivo ignorado por política de automação. Remova o bloqueio nas configurações antes de reprocessar.",
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 422 },
      );
    }

    if (media.status === "processing" && !isStaleProcessing) {
      return new Response(
        JSON.stringify({
          success: true,
          message: "Arquivo já está em processamento",
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Reset state and delegate all processing logic to process-media
    let resetQuery = supabase
      .from("media_files")
      .update({
        status: "pending",
        error_message: null,
        is_permanent_failure: false,
      })
      .eq("id", mediaFileId)
      .eq("user_id", user.id)
      .eq("status", media.status);
    if (media.last_attempt_at) resetQuery = resetQuery.eq("last_attempt_at", media.last_attempt_at);
    const { data: reset, error: resetError } = await resetQuery.select("id").maybeSingle();
    if (resetError) throw resetError;
    if (!reset) {
      return new Response(JSON.stringify({ success: true, message: "O estado do arquivo mudou; atualize a página" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const response = await invokeProcessMedia(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, mediaFileId);
    if (!response.ok) {
      throw new Error(`Falha ao reprocessar arquivo (${response.status})`);
    }

    return new Response(
      JSON.stringify({ success: true, message: "Reprocessamento disparado com sucesso" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );

  } catch (err) {
    return new Response(JSON.stringify({ success: false, message: String(err) }), { headers: corsHeaders, status: 500 });
  }
});
