/**
 * Etapa 4 — regras puras dos avisos push no PWA (sem I/O).
 *
 * Decisão 2026-12-19: sem envio pago ao cliente final; o canal
 * oficial de aviso ao profissional é push notification no PWA.
 * Documento novo e fila de revisão são AGRUPADOS com cooldown
 * (nunca um push por arquivo em lote); checklist completo avisa
 * na hora (com dedupe); pendência de documento faltante vira um
 * resumo diário só, sem spam.
 */

export const PUSH_EVENT_TYPES = [
  "new_document",
  "review_queue",
  "checklist_completed",
  "missing_docs_daily",
  "billing_due",
  "test",
  "legacy_file_saved",
] as const;

export type PushEventType = (typeof PUSH_EVENT_TYPES)[number];

export function isPushEventType(value: unknown): value is PushEventType {
  return typeof value === "string" &&
    (PUSH_EVENT_TYPES as readonly string[]).includes(value);
}

/** Coluna de preferência em user_settings por tipo de evento. */
export const PUSH_PREF_COLUMN: Record<PushEventType, string | null> = {
  new_document: "push_pref_new_documents",
  review_queue: "push_pref_review_queue",
  checklist_completed: "push_pref_checklist_completed",
  missing_docs_daily: "push_pref_missing_docs_daily",
  billing_due: "push_pref_billing",
  test: null,
  legacy_file_saved: null,
};

/**
 * Janela de agrupamento: dentro dela, novos eventos do mesmo tipo
 * não geram outro push (ficam registrados como suppressed_cooldown
 * e entram na contagem do próximo aviso/resumo diário).
 */
export const PUSH_COOLDOWN_MS: Record<PushEventType, number> = {
  new_document: 10 * 60 * 1000,
  review_queue: 15 * 60 * 1000,
  checklist_completed: 0,
  missing_docs_daily: 0, // 1x/dia via cron + dedupe por data
  billing_due: 0, // 1x/dia via cron + dedupe por data
  test: 0,
  legacy_file_saved: 0,
};

export function shouldSuppressForCooldown(args: {
  eventType: PushEventType;
  lastSentAt: string | null | undefined;
  now?: Date;
}): boolean {
  const cooldown = PUSH_COOLDOWN_MS[args.eventType];
  if (!cooldown || !args.lastSentAt) return false;
  const last = new Date(args.lastSentAt).getTime();
  if (Number.isNaN(last)) return false;
  const now = (args.now ?? new Date()).getTime();
  return now - last < cooldown;
}

export type PushLanguage = "pt-BR" | "en";

export function normalizePushLanguage(value: unknown): PushLanguage {
  return typeof value === "string" && value.toLowerCase().startsWith("en")
    ? "en"
    : "pt-BR";
}

export interface PushEventData {
  clientName?: string | null;
  fileName?: string | null;
  caseLabel?: string | null;
  /** Documentos agrupados desde o último aviso (inclui este). */
  groupedCount?: number;
  /** Resumo diário: clientes com pendência e itens faltantes. */
  pendingClients?: number;
  pendingItems?: number;
  /** Resumo de cobrança: vencidas e vencendo em até 3 dias. */
  overdueCount?: number;
  dueSoonCount?: number;
}

export interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
  renotify: boolean;
}

function clean(value: string | null | undefined, fallback: string): string {
  const text = (value ?? "").trim();
  return text.length > 0 ? text.slice(0, 80) : fallback;
}

/** Texto do push por tipo/idioma. Curto: nome do cliente, sem conteúdo do documento. */
export function buildPushMessage(
  eventType: PushEventType,
  language: PushLanguage,
  data: PushEventData = {},
): PushMessage {
  const en = language === "en";
  const client = clean(data.clientName, en ? "a client" : "um cliente");
  const grouped = Math.max(1, Math.floor(data.groupedCount ?? 1));

  switch (eventType) {
    case "new_document":
      return {
        title: grouped > 1
          ? (en ? `${grouped} new documents organized` : `${grouped} novos documentos organizados`)
          : (en ? `New document from ${client}` : `Novo documento de ${client}`),
        body: grouped > 1
          ? (en
            ? "Saved to the right client folders in Google Drive."
            : "Salvos nas pastas certas dos clientes no Google Drive.")
          : (en
            ? "Organized in Google Drive. Tap to view."
            : "Organizado no Google Drive. Toque para ver."),
        url: "/clients",
        tag: "swiftwapdrive-new-document",
        renotify: false,
      };
    case "review_queue":
      return {
        title: en ? "Document waiting for review" : "Documento aguardando revisão",
        body: en
          ? `A file from ${client} needs your confirmation before it is filed.`
          : `Um arquivo de ${client} precisa da sua confirmação antes de ser arquivado.`,
        url: "/files",
        tag: "swiftwapdrive-review-queue",
        renotify: false,
      };
    case "checklist_completed": {
      const caseLabel = clean(data.caseLabel, "");
      return {
        title: en ? "Documentation complete" : "Documentação completa",
        body: en
          ? `${client} sent everything${caseLabel ? ` for ${caseLabel}` : ""}.`
          : `${client} enviou tudo${caseLabel ? ` de ${caseLabel}` : ""}.`,
        url: "/clients",
        tag: "swiftwapdrive-checklist-completed",
        renotify: true,
      };
    }
    case "missing_docs_daily": {
      const clients = Math.max(0, Math.floor(data.pendingClients ?? 0));
      const items = Math.max(0, Math.floor(data.pendingItems ?? 0));
      return {
        title: en ? "Pending documents today" : "Documentos pendentes hoje",
        body: en
          ? `${items} document(s) still missing from ${clients} client(s). Tap to see who owes what.`
          : `Faltam ${items} documento(s) de ${clients} cliente(s). Toque para ver quem deve o quê.`,
        url: "/clients",
        tag: "swiftwapdrive-missing-docs-daily",
        renotify: false,
      };
    }
    case "billing_due": {
      const overdue = Math.max(0, Math.floor(data.overdueCount ?? 0));
      const dueSoon = Math.max(0, Math.floor(data.dueSoonCount ?? 0));
      return {
        title: en ? "Charges need attention" : "Cobranças pedindo atenção",
        body: en
          ? `${overdue} overdue and ${dueSoon} due within 3 days. Tap to review.`
          : `${overdue} vencida(s) e ${dueSoon} vencendo em até 3 dias. Toque para revisar.`,
        url: "/clients",
        tag: "swiftwapdrive-billing-due",
        renotify: false,
      };
    }
    case "test":
      return {
        title: en ? "Swiftwapdrive notifications on" : "Avisos do Swiftwapdrive ativados",
        body: en
          ? "This device will receive document alerts here."
          : "Este aparelho vai receber os avisos de documentos aqui.",
        url: "/settings?tab=general",
        tag: "swiftwapdrive-test",
        renotify: true,
      };
    default:
      return {
        title: "Swiftwapdrive",
        body: en ? "File saved to Google Drive." : "Arquivo salvo no Google Drive.",
        url: "/",
        tag: "swiftwapdrive-file-saved",
        renotify: false,
      };
  }
}

/** Data (YYYY-MM-DD) em America/Sao_Paulo para o dedupe do resumo diário. */
export function saoPauloDateKey(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
