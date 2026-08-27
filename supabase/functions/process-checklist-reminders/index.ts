/**
 * process-checklist-reminders — Cron diário: lembretes WhatsApp automáticos (Fase 4).
 * Chamado via pg_cron + service role. Respeita cooldown de 24h por checklist.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const REMINDER_COOLDOWN_MS = 24 * 60 * 60 * 1000;

const CATEGORY_LABELS: Record<string, string> = {
  identification: "Documento de identificação (RG/CNH)",
  financial_receipt: "Comprovante financeiro",
  proof_of_residence: "Comprovante de residência",
  contract: "Contrato",
  invoice: "Nota fiscal",
  other: "Outro documento",
};

type ChecklistRow = {
  id: string;
  user_id: string;
  sender_phone_normalized: string;
  sender_display_name: string | null;
  case_label: string;
  required_categories: string[];
  last_reminder_at: string | null;
};

async function getMissingCategories(
  admin: ReturnType<typeof createClient>,
  checklist: ChecklistRow,
): Promise<string[]> {
  const required = checklist.required_categories ?? [];
  const phone = checklist.sender_phone_normalized;

  const { data: received } = await admin
    .from("media_files")
    .select("document_category")
    .eq("user_id", checklist.user_id)
    .eq("status", "completed")
    .or(`sender_phone.ilike.%${phone}%,sender_phone.ilike.%${phone.slice(-11)}%`)
    .in("extraction_status", ["completed", "low_confidence"])
    .not("document_category", "is", null);

  const receivedSet = new Set(
    (received ?? []).map((r) => r.document_category).filter(Boolean),
  );
  return required.filter((cat) => !receivedSet.has(cat));
}

async function sendWhatsAppReminder(
  admin: ReturnType<typeof createClient>,
  checklist: ChecklistRow,
  missing: string[],
): Promise<void> {
  const { data: waConn } = await admin
    .from("whatsapp_connections")
    .select("id, meta_phone_number_id, phone_number_id")
    .eq("user_id", checklist.user_id)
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
    throw new Error(`WhatsApp não conectado para user ${checklist.user_id}`);
  }

  const displayName = checklist.sender_display_name || "";
  const caseLabel = checklist.case_label || "seu caso";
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
        to: checklist.sender_phone_normalized,
        type: "text",
        text: { preview_url: false, body: textBody },
      }),
    },
  );

  if (!waRes.ok) {
    const err = await waRes.text();
    throw new Error(`Falha WhatsApp HTTP ${waRes.status}: ${err}`);
  }

  await admin
    .from("contact_document_checklists")
    .update({ last_reminder_at: new Date().toISOString() })
    .eq("id", checklist.id);
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (token !== SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error("Não autorizado");
    }

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const cooldownCutoff = new Date(Date.now() - REMINDER_COOLDOWN_MS).toISOString();

    const { data: checklists, error } = await admin
      .from("contact_document_checklists")
      .select("id, user_id, sender_phone_normalized, sender_display_name, case_label, required_categories, last_reminder_at")
      .eq("whatsapp_reminder_enabled", true);

    if (error) throw error;

    const eligible = (checklists ?? []).filter((cl) =>
      !cl.last_reminder_at || cl.last_reminder_at < cooldownCutoff
    ) as ChecklistRow[];

    let sent = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (const checklist of eligible) {
      try {
        const missing = await getMissingCategories(admin, checklist);
        if (missing.length === 0) {
          skipped += 1;
          continue;
        }
        await sendWhatsAppReminder(admin, checklist, missing);
        sent += 1;
      } catch (err) {
        console.error("[process-checklist-reminders]", checklist.id, err);
        errors.push(`${checklist.id}: ${String(err)}`);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        processed: eligible.length,
        sent,
        skipped,
        errors,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("[process-checklist-reminders]", err);
    return new Response(
      JSON.stringify({ success: false, message: String(err) }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 },
    );
  }
});
