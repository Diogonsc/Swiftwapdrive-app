/**
 * send-checklist-reminder — Envia lembrete WhatsApp com documentos faltantes (Fase 4).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const CATEGORY_LABELS: Record<string, string> = {
  identification: "Documento de identificação (RG/CNH)",
  financial_receipt: "Comprovante financeiro",
  proof_of_residence: "Comprovante de residência",
  contract: "Contrato",
  invoice: "Nota fiscal",
  other: "Outro documento",
};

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

    const body = await req.json().catch(() => ({}));
    const checklistId = body.checklistId as string | undefined;
    if (!checklistId) throw new Error("checklistId é obrigatório");

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const { data: checklist, error: clError } = await admin
      .from("contact_document_checklists")
      .select("*")
      .eq("id", checklistId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (clError || !checklist) throw new Error("Checklist não encontrado");

    const required = (checklist.required_categories as string[]) ?? [];
    const phone = checklist.sender_phone_normalized as string;

    const { data: received } = await admin
      .from("media_files")
      .select("document_category")
      .eq("user_id", user.id)
      .eq("status", "completed")
      .or(`sender_phone.ilike.%${phone}%,sender_phone.ilike.%${phone.slice(-11)}%`)
      .in("extraction_status", ["completed", "low_confidence"])
      .not("document_category", "is", null);

    const receivedSet = new Set(
      (received ?? []).map((r) => r.document_category).filter(Boolean),
    );
    const missing = required.filter((cat) => !receivedSet.has(cat));

    if (missing.length === 0) {
      return new Response(
        JSON.stringify({ success: true, message: "Nenhum documento pendente", missing: [] }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { data: waConn } = await admin
      .from("whatsapp_connections")
      .select("id, meta_phone_number_id, phone_number_id")
      .eq("user_id", user.id)
      .eq("status", "connected")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    const phoneNumberId = waConn?.meta_phone_number_id || waConn?.phone_number_id;
    let storedToken: string | null = null;
    if (waConn?.id) {
      const { data: secrets } = await admin
        .from("whatsapp_connection_secrets")
        .select("meta_access_token")
        .eq("connection_id", waConn.id)
        .maybeSingle();
      storedToken = secrets?.meta_access_token ?? null;
    }
    const accessToken = storedToken || Deno.env.get("META_ACCESS_TOKEN");

    if (!phoneNumberId || !accessToken) {
      throw new Error("WhatsApp não conectado ou token indisponível para envio");
    }

    const displayName = (checklist.sender_display_name as string) || "cliente";
    const caseLabel = (checklist.case_label as string) || "seu caso";
    const missingList = missing.map((m) => `• ${CATEGORY_LABELS[m] ?? m}`).join("\n");
    const textBody =
      `Olá${displayName ? `, ${displayName}` : ""}! ` +
      `Para dar andamento em *${caseLabel}*, ainda precisamos dos seguintes documentos:\n\n` +
      `${missingList}\n\n` +
      `Por favor, envie pelo WhatsApp. Obrigado!`;

    const waRes = await fetch(
      `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: phone,
          type: "text",
          text: { preview_url: false, body: textBody },
        }),
      },
    );

    if (!waRes.ok) {
      const err = await waRes.text();
      throw new Error(`Falha ao enviar WhatsApp: HTTP ${waRes.status} — ${err}`);
    }

    await admin
      .from("contact_document_checklists")
      .update({ last_reminder_at: new Date().toISOString() })
      .eq("id", checklistId);

    return new Response(
      JSON.stringify({
        success: true,
        message: "Lembrete enviado",
        missing,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("[send-checklist-reminder]", err);
    return new Response(
      JSON.stringify({ success: false, message: String(err) }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 },
    );
  }
});
