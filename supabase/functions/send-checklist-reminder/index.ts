/**
 * send-checklist-reminder — Lembrete de documento faltante (Etapa 3).
 *
 * Fluxo obrigatório de aprovação:
 * 1) mode=preview: devolve itens faltantes, texto sugerido e estado
 *    da janela de 24h. Nada é enviado.
 * 2) mode=send: exige approvedText (texto que o profissional viu,
 *    editou se quis e aprovou). Dentro da janela de 24h envia texto
 *    livre; fora dela bloqueia o texto livre e só envia template se
 *    houver template aprovado configurado E approvedTemplateSend.
 * Todo envio/bloqueio fica registrado em checklist_reminder_log.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { buildReminderMessage } from "../_shared/missingDocs.ts";
import {
  checklistWindow,
  evaluateChecklistForUser,
  logReminder,
  markReminderSent,
  reminderTemplateName,
  sendWhatsAppTemplate,
  sendWhatsAppText,
  syncChecklistCompletedAt,
  type ChecklistRow,
} from "../_shared/checklistReminder.ts";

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

function jsonResponse(
  corsHeaders: Record<string, string>,
  body: Record<string, unknown>,
  status = 200,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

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
    const mode = (body.mode as string | undefined) ?? "preview";
    const locale = typeof body.locale === "string" ? body.locale : "pt-BR";
    if (!checklistId) throw new Error("checklistId é obrigatório");
    if (mode !== "preview" && mode !== "send") throw new Error("mode inválido");

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const { data: checklist, error: clError } = await admin
      .from("contact_document_checklists")
      .select("*")
      .eq("id", checklistId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (clError || !checklist) throw new Error("Checklist não encontrado");
    const row = checklist as ChecklistRow;

    const evaluation = await evaluateChecklistForUser(admin, row);
    await syncChecklistCompletedAt(admin, row, evaluation);
    const missingLabels = evaluation.missingItems.map(
      (entry) => CATEGORY_LABELS[entry.item.label] ?? entry.item.label,
    );
    const window = await checklistWindow(admin, row);
    const templateConfigured = Boolean(reminderTemplateName());
    const suggestedText = buildReminderMessage({
      displayName: row.sender_display_name,
      caseLabel: row.case_label || "seu caso",
      missingLabels,
      locale,
    });

    const preview = {
      success: true,
      missing: missingLabels,
      received: evaluation.receivedItems.map((entry) => entry.item.label),
      complete: evaluation.complete,
      messageText: suggestedText,
      window,
      requiresTemplate: !window.open,
      templateConfigured,
    };

    if (mode === "preview") return jsonResponse(corsHeaders, preview);

    // ---- Envio: só com aprovação explícita do texto ----
    const approvedText = typeof body.approvedText === "string"
      ? body.approvedText.trim()
      : "";
    if (!approvedText) {
      return jsonResponse(corsHeaders, {
        ...preview,
        success: false,
        code: "approval_required",
        message: "Envio exige o texto aprovado pelo profissional (approvedText).",
      }, 400);
    }

    if (missingLabels.length === 0) {
      return jsonResponse(corsHeaders, {
        ...preview,
        message: "Nenhum documento pendente",
      });
    }

    if (!window.open) {
      const approvedTemplateSend = body.approvedTemplateSend === true;
      if (!templateConfigured || !approvedTemplateSend) {
        await logReminder(admin, {
          userId: user.id,
          checklistId: row.id,
          channel: "whatsapp_freeform",
          status: "blocked_outside_window",
          sentBy: "manual",
          missingLabels,
          messageText: approvedText,
          errorMessage: templateConfigured
            ? "Fora da janela de 24h; template não aprovado neste envio."
            : "Fora da janela de 24h e sem template aprovado configurado.",
        });
        return jsonResponse(corsHeaders, {
          ...preview,
          success: false,
          code: "outside_24h_window",
          message: templateConfigured
            ? "Fora da janela de 24h: texto livre bloqueado. Aprove o envio por template para continuar."
            : "Fora da janela de 24h: texto livre bloqueado e nenhum template aprovado está configurado.",
        }, 409);
      }

      try {
        await sendWhatsAppTemplate(admin, user.id, row.sender_phone_normalized, {
          displayName: row.sender_display_name ?? "",
          caseLabel: row.case_label || "seu caso",
          missingLabels,
          locale,
        });
      } catch (err) {
        await logReminder(admin, {
          userId: user.id,
          checklistId: row.id,
          channel: "whatsapp_template",
          status: "failed",
          sentBy: "manual",
          missingLabels,
          messageText: approvedText,
          errorMessage: String(err),
        });
        throw err;
      }
      await markReminderSent(admin, row.id);
      await logReminder(admin, {
        userId: user.id,
        checklistId: row.id,
        channel: "whatsapp_template",
        status: "sent",
        sentBy: "manual",
        missingLabels,
        messageText: approvedText,
      });
      return jsonResponse(corsHeaders, {
        ...preview,
        message: "Lembrete enviado por template",
        channel: "whatsapp_template",
      });
    }

    try {
      await sendWhatsAppText(admin, user.id, row.sender_phone_normalized, approvedText);
    } catch (err) {
      await logReminder(admin, {
        userId: user.id,
        checklistId: row.id,
        channel: "whatsapp_freeform",
        status: "failed",
        sentBy: "manual",
        missingLabels,
        messageText: approvedText,
        errorMessage: String(err),
      });
      throw err;
    }
    await markReminderSent(admin, row.id);
    await logReminder(admin, {
      userId: user.id,
      checklistId: row.id,
      channel: "whatsapp_freeform",
      status: "sent",
      sentBy: "manual",
      missingLabels,
      messageText: approvedText,
    });
    return jsonResponse(corsHeaders, {
      ...preview,
      message: "Lembrete enviado",
      channel: "whatsapp_freeform",
    });
  } catch (err) {
    console.error("[send-checklist-reminder]", err);
    return jsonResponse(corsHeaders, {
      success: false,
      message: String(err),
    }, 500);
  }
});
