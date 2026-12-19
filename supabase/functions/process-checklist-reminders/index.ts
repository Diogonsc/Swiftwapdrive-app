/**
 * process-checklist-reminders — Cron diário de lembretes automáticos
 * (Etapa 3). Automático é OPT-IN em duas camadas, desligado por padrão:
 * flag missing_docs_enabled do usuário E whatsapp_reminder_enabled do
 * checklist. Além disso: cooldown de 24h por checklist e janela de
 * 24h da Meta aberta (fora dela, não envia texto livre nem template
 * pago sem desenho aprovado). Chamado via pg_cron com segredo interno.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { isInternalRequest } from "../_shared/internalAuth.ts";
import { buildReminderMessage } from "../_shared/missingDocs.ts";
import {
  checklistWindow,
  evaluateChecklistForUser,
  logReminder,
  markReminderSent,
  sendWhatsAppText,
  syncChecklistCompletedAt,
  type ChecklistRow,
} from "../_shared/checklistReminder.ts";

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

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const isInternal = isInternalRequest(req.headers, {
      internalSecret: Deno.env.get("INTERNAL_FUNCTION_SECRET"),
      serviceRoleKey: SUPABASE_SERVICE_ROLE_KEY,
    });
    if (!isInternal) throw new Error("Não autorizado");

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const cooldownCutoff = new Date(Date.now() - REMINDER_COOLDOWN_MS).toISOString();

    // Opt-in do checklist (whatsapp_reminder_enabled, default false).
    const { data: checklists, error } = await admin
      .from("contact_document_checklists")
      .select("*")
      .eq("whatsapp_reminder_enabled", true);
    if (error) throw error;

    // Opt-in da Etapa 3 por usuário (missing_docs_enabled).
    const userIds = [...new Set((checklists ?? []).map((cl) => cl.user_id as string))];
    const enabledUsers = new Set<string>();
    if (userIds.length > 0) {
      const { data: settings } = await admin
        .from("user_settings")
        .select("user_id, missing_docs_enabled")
        .in("user_id", userIds);
      for (const row of settings ?? []) {
        if (row.missing_docs_enabled) enabledUsers.add(row.user_id as string);
      }
    }

    const eligible = ((checklists ?? []) as ChecklistRow[]).filter((cl) =>
      enabledUsers.has(cl.user_id)
      && (!cl.last_reminder_at || cl.last_reminder_at < cooldownCutoff)
    );

    let sent = 0;
    let skippedComplete = 0;
    let skippedOutsideWindow = 0;
    const errors: string[] = [];

    for (const checklist of eligible) {
      try {
        const evaluation = await evaluateChecklistForUser(admin, checklist);
        await syncChecklistCompletedAt(admin, checklist, evaluation);
        const missingLabels = evaluation.missingItems.map(
          (entry) => CATEGORY_LABELS[entry.item.label] ?? entry.item.label,
        );
        if (missingLabels.length === 0) {
          skippedComplete += 1;
          continue;
        }

        const window = await checklistWindow(admin, checklist);
        if (!window.open) {
          // Fora da janela: nunca texto livre; template pago automático
          // não está aprovado — só conta como pulado.
          skippedOutsideWindow += 1;
          continue;
        }

        const text = buildReminderMessage({
          displayName: checklist.sender_display_name,
          caseLabel: checklist.case_label || "seu caso",
          missingLabels,
        });
        await sendWhatsAppText(
          admin,
          checklist.user_id,
          checklist.sender_phone_normalized,
          text,
        );
        await markReminderSent(admin, checklist.id);
        await logReminder(admin, {
          userId: checklist.user_id,
          checklistId: checklist.id,
          channel: "whatsapp_freeform",
          status: "sent",
          sentBy: "automatic",
          missingLabels,
          messageText: text,
        });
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
        skippedComplete,
        skippedOutsideWindow,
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
