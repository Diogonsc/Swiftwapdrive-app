/**
 * Etapa 3 — avaliação de checklist + envio de lembrete WhatsApp.
 * Compartilhado entre send-checklist-reminder (manual, com aprovação)
 * e process-checklist-reminders (automático opt-in via cron).
 *
 * Janela de 24h da Meta: texto livre só dentro da janela. Fora dela,
 * só template aprovado — e apenas se WHATSAPP_REMINDER_TEMPLATE_NAME
 * estiver configurado (template criado/aprovado na Meta) e o envio
 * for explicitamente aprovado. Sem template configurado, bloqueia.
 */
import {
  evaluateChecklist,
  itemsFromCategories,
  parseChecklistItems,
  whatsappWindow,
  type ChecklistEvaluation,
  type ChecklistItem,
  type WhatsAppWindow,
} from "./missingDocs.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AdminClient = any;

export interface ChecklistRow {
  id: string;
  user_id: string;
  sender_phone_normalized: string;
  sender_display_name: string | null;
  case_label: string;
  required_categories: string[];
  whatsapp_reminder_enabled: boolean;
  last_reminder_at: string | null;
  items?: unknown;
  template_key?: string | null;
  completed_at?: string | null;
  created_at?: string;
}

export function checklistItemsOf(checklist: ChecklistRow): ChecklistItem[] {
  const items = parseChecklistItems(checklist.items);
  if (items.length > 0) return items;
  return itemsFromCategories(checklist.required_categories ?? []);
}

function normalizePhone(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

function samePhone(a: string | null | undefined, b: string): boolean {
  const left = normalizePhone(a);
  const right = normalizePhone(b);
  if (!left || !right) return false;
  if (left === right) return true;
  // Tolera diferença de código do país (55) entre remetente e checklist.
  return left.endsWith(right) || right.endsWith(left);
}

/** Documentos classificados do contato + avaliação dos itens. */
export async function evaluateChecklistForUser(
  admin: AdminClient,
  checklist: ChecklistRow,
): Promise<ChecklistEvaluation> {
  const items = checklistItemsOf(checklist);
  const { data: rows } = await admin
    .from("media_files")
    .select("id, file_name, sender_phone, document_category, extraction_status, received_at, processed_at, google_drive_url, media_extractions ( extracted_fields )")
    .eq("user_id", checklist.user_id)
    .eq("status", "completed")
    .eq("extraction_status", "completed")
    .not("document_category", "is", null)
    .order("received_at", { ascending: false })
    .limit(500);

  const documents = (rows ?? [])
    .filter((row: Record<string, unknown>) =>
      samePhone(row.sender_phone as string, checklist.sender_phone_normalized))
    .map((row: Record<string, unknown>) => {
      const join = row.media_extractions as
        | { extracted_fields: unknown }
        | { extracted_fields: unknown }[]
        | null;
      const extraction = Array.isArray(join) ? join[0] : join;
      return {
        id: row.id as string,
        file_name: row.file_name as string | null,
        document_category: row.document_category as string | null,
        extraction_status: row.extraction_status as string | null,
        received_at: row.received_at as string | null,
        processed_at: row.processed_at as string | null,
        google_drive_url: row.google_drive_url as string | null,
        extracted_fields: extraction?.extracted_fields ?? null,
      };
    });

  return evaluateChecklist(items, documents);
}

/**
 * Última entrada do cliente: tabela de atividade (webhook, Etapa 3)
 * ou, como fallback, o último arquivo recebido dele. Sem registro,
 * janela fechada (conservador).
 */
export async function lastInboundAt(
  admin: AdminClient,
  userId: string,
  phone: string,
): Promise<string | null> {
  const candidates: string[] = [];

  const { data: activity } = await admin
    .from("whatsapp_contact_activity")
    .select("sender_phone_normalized, last_inbound_at")
    .eq("user_id", userId);
  for (const row of activity ?? []) {
    if (samePhone(row.sender_phone_normalized, phone) && row.last_inbound_at) {
      candidates.push(row.last_inbound_at as string);
    }
  }

  const { data: media } = await admin
    .from("media_files")
    .select("sender_phone, received_at")
    .eq("user_id", userId)
    .order("received_at", { ascending: false })
    .limit(500);
  for (const row of media ?? []) {
    if (samePhone(row.sender_phone, phone) && row.received_at) {
      candidates.push(row.received_at as string);
      break;
    }
  }

  if (candidates.length === 0) return null;
  return candidates.sort().at(-1) ?? null;
}

export async function checklistWindow(
  admin: AdminClient,
  checklist: ChecklistRow,
): Promise<WhatsAppWindow> {
  return whatsappWindow(
    await lastInboundAt(admin, checklist.user_id, checklist.sender_phone_normalized),
  );
}

async function whatsappCredentials(
  admin: AdminClient,
  userId: string,
): Promise<{ phoneNumberId: string; accessToken: string }> {
  const { data: waConn } = await admin
    .from("whatsapp_connections")
    .select("id, meta_phone_number_id, phone_number_id")
    .eq("user_id", userId)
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
  return { phoneNumberId, accessToken };
}

async function postWhatsAppMessage(
  admin: AdminClient,
  userId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const { phoneNumberId, accessToken } = await whatsappCredentials(admin, userId);
  const res = await fetch(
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
        ...payload,
      }),
    },
  );
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Falha ao enviar WhatsApp: HTTP ${res.status} — ${err}`);
  }
}

/** Texto livre — chamar somente com janela de 24h aberta e texto aprovado. */
export async function sendWhatsAppText(
  admin: AdminClient,
  userId: string,
  to: string,
  text: string,
): Promise<void> {
  await postWhatsAppMessage(admin, userId, {
    to,
    type: "text",
    text: { preview_url: false, body: text },
  });
}

/**
 * Template aprovado na Meta (mensagem iniciada pela empresa, paga).
 * Preparado, mas inativo até WHATSAPP_REMINDER_TEMPLATE_NAME ser
 * configurado com um template aprovado — nenhum gasto sem isso.
 * Parâmetros esperados do template: {{1}} nome, {{2}} caso,
 * {{3}} lista de documentos faltantes.
 */
export function reminderTemplateName(): string | null {
  return Deno.env.get("WHATSAPP_REMINDER_TEMPLATE_NAME")?.trim() || null;
}

export async function sendWhatsAppTemplate(
  admin: AdminClient,
  userId: string,
  to: string,
  args: { displayName: string; caseLabel: string; missingLabels: string[]; locale?: string },
): Promise<void> {
  const templateName = reminderTemplateName();
  if (!templateName) {
    throw new Error("Template de lembrete não configurado/aprovado na Meta");
  }
  const language = Deno.env.get("WHATSAPP_REMINDER_TEMPLATE_LANG")?.trim()
    || (args.locale?.startsWith("en") ? "en_US" : "pt_BR");
  await postWhatsAppMessage(admin, userId, {
    to,
    type: "template",
    template: {
      name: templateName,
      language: { code: language },
      components: [{
        type: "body",
        parameters: [
          { type: "text", text: args.displayName || "cliente" },
          { type: "text", text: args.caseLabel },
          { type: "text", text: args.missingLabels.join(", ") },
        ],
      }],
    },
  });
}

export async function logReminder(
  admin: AdminClient,
  entry: {
    userId: string;
    checklistId: string;
    channel: "whatsapp_freeform" | "whatsapp_template";
    status: "sent" | "blocked_outside_window" | "failed";
    sentBy: "manual" | "automatic";
    missingLabels: string[];
    messageText?: string | null;
    errorMessage?: string | null;
  },
): Promise<void> {
  const { error } = await admin.from("checklist_reminder_log").insert({
    user_id: entry.userId,
    checklist_id: entry.checklistId,
    channel: entry.channel,
    status: entry.status,
    sent_by: entry.sentBy,
    missing_items: entry.missingLabels,
    message_text: entry.messageText ?? null,
    error_message: entry.errorMessage ?? null,
  });
  if (error) console.warn("[checklist-reminder-log]", error.message);
}

export async function markReminderSent(
  admin: AdminClient,
  checklistId: string,
): Promise<void> {
  await admin
    .from("contact_document_checklists")
    .update({ last_reminder_at: new Date().toISOString() })
    .eq("id", checklistId);
}

/** Mantém completed_at em dia com a avaliação atual. */
export async function syncChecklistCompletedAt(
  admin: AdminClient,
  checklist: ChecklistRow,
  evaluation: ChecklistEvaluation,
): Promise<void> {
  const completedAt = evaluation.complete
    ? (checklist.completed_at ?? new Date().toISOString())
    : null;
  if (completedAt === (checklist.completed_at ?? null)) return;
  await admin
    .from("contact_document_checklists")
    .update({ completed_at: completedAt })
    .eq("id", checklist.id);
}
