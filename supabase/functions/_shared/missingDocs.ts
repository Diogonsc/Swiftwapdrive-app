/**
 * Lógica pura da Etapa 3 (alerta de documento faltante).
 * Sem dependências — testável no Vitest, usada no painel (via
 * src/lib/missingDocs.ts) e nas Edge Functions de lembrete.
 *
 * Regras de confiança:
 * - Item fecha sozinho só com documento classificado com confiança
 *   (extraction_status = completed; low_confidence não fecha).
 * - Um documento fecha no máximo um item (RG não fecha RG + CTPS).
 * - Item específico (procuração, CTPS, certidão...) usa
 *   matchMode "keyword": exige a palavra-chave no nome do arquivo ou
 *   nos campos extraídos (ex.: título do contrato), senão fica
 *   pendente para conferência/marcação manual. Item genérico usa
 *   matchMode "category": a categoria classificada basta.
 * - Cobrança ao cliente nunca é automática por padrão: o envio manual
 *   exige texto aprovado; fora da janela de 24h da Meta o texto livre
 *   é bloqueado e só template aprovado (opt-in explícito) pode sair.
 */

export const MISSING_DOC_CATEGORIES = [
  "identification",
  "financial_receipt",
  "proof_of_residence",
  "contract",
  "invoice",
  "other",
] as const;

export type MissingDocCategory = (typeof MISSING_DOC_CATEGORIES)[number];

export type ChecklistMatchMode = "category" | "keyword";

export interface ChecklistItem {
  key: string;
  label: string;
  categories: MissingDocCategory[];
  matchMode: ChecklistMatchMode;
  keywords: string[];
  /** Marcação manual do profissional (ISO). Vence a detecção automática. */
  manualReceivedAt?: string | null;
}

export interface ChecklistTemplateItem {
  key: string;
  /** Chave i18n do rótulo (clients.missingDocs.items.<labelKey>). */
  labelKey: string;
  categories: MissingDocCategory[];
  matchMode: ChecklistMatchMode;
  keywords: string[];
}

export interface ChecklistTemplate {
  key: string;
  /** Chave i18n do nome (clients.missingDocs.templates.<nameKey>). */
  nameKey: string;
  items: ChecklistTemplateItem[];
}

/** Modelos prontos por tipo de caso. Editáveis ao aplicar e salvaveis
 *  como modelo próprio (checklist_templates). */
export const BUILTIN_CHECKLIST_TEMPLATES: ChecklistTemplate[] = [
  {
    key: "case_opening",
    nameKey: "caseOpening",
    items: [
      { key: "id_document", labelKey: "idDocument", categories: ["identification"], matchMode: "category", keywords: ["rg", "cpf", "cnh", "identidade"] },
      { key: "proof_of_residence", labelKey: "proofOfResidence", categories: ["proof_of_residence"], matchMode: "category", keywords: [] },
      { key: "power_of_attorney", labelKey: "powerOfAttorney", categories: ["contract", "other"], matchMode: "keyword", keywords: ["procuracao"] },
      { key: "fee_contract", labelKey: "feeContract", categories: ["contract"], matchMode: "keyword", keywords: ["honorario", "contrato"] },
    ],
  },
  {
    key: "probate",
    nameKey: "probate",
    items: [
      { key: "death_certificate", labelKey: "deathCertificate", categories: ["other", "identification"], matchMode: "keyword", keywords: ["obito", "certidao"] },
      { key: "heirs_id", labelKey: "heirsId", categories: ["identification"], matchMode: "category", keywords: [] },
      { key: "proof_of_residence", labelKey: "proofOfResidence", categories: ["proof_of_residence"], matchMode: "category", keywords: [] },
      { key: "property_record", labelKey: "propertyRecord", categories: ["other", "contract"], matchMode: "keyword", keywords: ["matricula", "escritura", "imovel"] },
      { key: "bank_statements", labelKey: "bankStatements", categories: ["financial_receipt"], matchMode: "keyword", keywords: ["extrato", "saldo"] },
    ],
  },
  {
    key: "labor",
    nameKey: "labor",
    items: [
      { key: "id_document", labelKey: "idDocument", categories: ["identification"], matchMode: "category", keywords: [] },
      { key: "work_card", labelKey: "workCard", categories: ["identification", "other"], matchMode: "keyword", keywords: ["ctps", "carteira de trabalho", "carteira"] },
      { key: "employment_contract", labelKey: "employmentContract", categories: ["contract"], matchMode: "category", keywords: [] },
      { key: "payslips", labelKey: "payslips", categories: ["financial_receipt"], matchMode: "keyword", keywords: ["holerite", "contracheque", "salario"] },
      { key: "proof_of_residence", labelKey: "proofOfResidence", categories: ["proof_of_residence"], matchMode: "category", keywords: [] },
    ],
  },
  {
    key: "real_estate",
    nameKey: "realEstate",
    items: [
      { key: "id_document", labelKey: "idDocument", categories: ["identification"], matchMode: "category", keywords: [] },
      { key: "proof_of_residence", labelKey: "proofOfResidence", categories: ["proof_of_residence"], matchMode: "category", keywords: [] },
      { key: "property_record", labelKey: "propertyRecord", categories: ["other", "contract"], matchMode: "keyword", keywords: ["matricula", "escritura"] },
      { key: "sale_or_lease_contract", labelKey: "saleOrLeaseContract", categories: ["contract"], matchMode: "category", keywords: [] },
      { key: "payment_receipt", labelKey: "paymentReceipt", categories: ["financial_receipt"], matchMode: "category", keywords: [] },
    ],
  },
  {
    key: "contract",
    nameKey: "contract",
    items: [
      { key: "parties_id", labelKey: "partiesId", categories: ["identification"], matchMode: "category", keywords: [] },
      { key: "proof_of_residence", labelKey: "proofOfResidence", categories: ["proof_of_residence"], matchMode: "category", keywords: [] },
      { key: "signed_contract", labelKey: "signedContract", categories: ["contract"], matchMode: "category", keywords: [] },
      { key: "invoice_or_receipt", labelKey: "invoiceOrReceipt", categories: ["invoice", "financial_receipt"], matchMode: "category", keywords: [] },
    ],
  },
];

export function isMissingDocCategory(value: unknown): value is MissingDocCategory {
  return typeof value === "string"
    && (MISSING_DOC_CATEGORIES as readonly string[]).includes(value);
}

/** Minúsculas sem acento, para casar palavra-chave ("procuração" ~ "procuracao"). */
export function normalizeDocText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function extractedText(raw: unknown): string {
  const parts: string[] = [];
  const visit = (value: unknown) => {
    if (value == null) return;
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (typeof value === "object") { Object.values(value).forEach(visit); return; }
    parts.push(String(value));
  };
  visit(raw);
  return parts.join(" ");
}

export interface ChecklistDocument {
  id: string;
  file_name?: string | null;
  document_category?: string | null;
  extraction_status?: string | null;
  received_at?: string | null;
  processed_at?: string | null;
  google_drive_url?: string | null;
  extracted_fields?: unknown;
}

export interface EvaluatedItem {
  item: ChecklistItem;
  received: boolean;
  /** Documento que fechou o item (null em marcação manual/pendente). */
  document: ChecklistDocument | null;
  manual: boolean;
}

export interface ChecklistEvaluation {
  items: EvaluatedItem[];
  receivedItems: EvaluatedItem[];
  missingItems: EvaluatedItem[];
  complete: boolean;
}

function documentMatchesItem(doc: ChecklistDocument, item: ChecklistItem): boolean {
  // Só classificação confiável fecha item sozinho.
  if (doc.extraction_status !== "completed") return false;
  if (!doc.document_category || !item.categories.includes(doc.document_category as MissingDocCategory)) {
    return false;
  }
  if (item.matchMode !== "keyword") return true;
  const keywords = item.keywords.map(normalizeDocText).filter(Boolean);
  if (keywords.length === 0) return true;
  const haystack = normalizeDocText(
    `${doc.file_name ?? ""} ${extractedText(doc.extracted_fields)}`,
  );
  return keywords.some((keyword) => haystack.includes(keyword));
}

/**
 * Avalia o checklist contra os documentos do cliente.
 * Atribuição gulosa na ordem dos itens, um documento por item;
 * itens "keyword" são avaliados primeiro para não perderem o
 * documento específico para um item genérico da mesma categoria.
 */
export function evaluateChecklist(
  items: ChecklistItem[],
  documents: ChecklistDocument[],
): ChecklistEvaluation {
  const usedDocumentIds = new Set<string>();
  const results = new Map<string, EvaluatedItem>();

  const ordered = [
    ...items.filter((item) => item.matchMode === "keyword" && !item.manualReceivedAt),
    ...items.filter((item) => item.matchMode !== "keyword" && !item.manualReceivedAt),
  ];

  for (const item of items) {
    if (item.manualReceivedAt) {
      results.set(item.key, { item, received: true, document: null, manual: true });
    }
  }

  for (const item of ordered) {
    const doc = documents.find(
      (candidate) => !usedDocumentIds.has(candidate.id)
        && documentMatchesItem(candidate, item),
    );
    if (doc) usedDocumentIds.add(doc.id);
    results.set(item.key, {
      item,
      received: Boolean(doc),
      document: doc ?? null,
      manual: false,
    });
  }

  const evaluated = items.map((item) => results.get(item.key)!);
  const missingItems = evaluated.filter((entry) => !entry.received);
  return {
    items: evaluated,
    receivedItems: evaluated.filter((entry) => entry.received),
    missingItems,
    complete: items.length > 0 && missingItems.length === 0,
  };
}

/** Itens de checklist legado (só categorias) viram itens genéricos. */
export function itemsFromCategories(categories: string[]): ChecklistItem[] {
  return categories.filter(isMissingDocCategory).map((category) => ({
    key: category,
    label: category,
    categories: [category],
    matchMode: "category" as const,
    keywords: [],
  }));
}

/** Valida/normaliza itens vindos do banco (JSONB) ou do formulário. */
export function parseChecklistItems(raw: unknown): ChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  const items: ChecklistItem[] = [];
  const seenKeys = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const label = typeof obj.label === "string" ? obj.label.trim() : "";
    if (!label) continue;
    const categories = Array.isArray(obj.categories)
      ? obj.categories.filter(isMissingDocCategory)
      : [];
    if (categories.length === 0) continue;
    let key = typeof obj.key === "string" && obj.key.trim()
      ? obj.key.trim()
      : normalizeDocText(label).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    if (!key) key = `item_${items.length + 1}`;
    if (seenKeys.has(key)) key = `${key}_${items.length + 1}`;
    seenKeys.add(key);
    items.push({
      key,
      label: label.slice(0, 160),
      categories,
      matchMode: obj.matchMode === "keyword" ? "keyword" : "category",
      keywords: Array.isArray(obj.keywords)
        ? obj.keywords.filter((k): k is string => typeof k === "string" && k.trim().length > 0)
          .map((k) => k.trim().slice(0, 60)).slice(0, 8)
        : [],
      manualReceivedAt: typeof obj.manualReceivedAt === "string" ? obj.manualReceivedAt : null,
    });
  }
  return items;
}

/** Categorias exigidas (compatibilidade com required_categories). */
export function requiredCategoriesFromItems(items: ChecklistItem[]): MissingDocCategory[] {
  return [...new Set(items.flatMap((item) => item.categories))];
}

/** Dias inteiros de pendência desde a criação do checklist. */
export function pendingDays(createdAt: string, now: Date = new Date()): number {
  const created = new Date(createdAt).getTime();
  if (!Number.isFinite(created)) return 0;
  return Math.max(0, Math.floor((now.getTime() - created) / 86_400_000));
}

export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface WhatsAppWindow {
  open: boolean;
  lastInboundAt: string | null;
  expiresAt: string | null;
}

/**
 * Janela de atendimento de 24h da Meta: texto livre só dentro de 24h
 * da última mensagem recebida do cliente. Sem registro de entrada,
 * janela fechada (conservador: exige template aprovado).
 */
export function whatsappWindow(
  lastInboundAt: string | null | undefined,
  now: Date = new Date(),
): WhatsAppWindow {
  if (!lastInboundAt) return { open: false, lastInboundAt: null, expiresAt: null };
  const last = new Date(lastInboundAt).getTime();
  if (!Number.isFinite(last)) return { open: false, lastInboundAt: null, expiresAt: null };
  const expires = last + WHATSAPP_WINDOW_MS;
  return {
    open: now.getTime() < expires,
    lastInboundAt: new Date(last).toISOString(),
    expiresAt: new Date(expires).toISOString(),
  };
}

/** Texto do lembrete (o profissional vê/edita e aprova antes de enviar). */
export function buildReminderMessage(args: {
  displayName?: string | null;
  caseLabel: string;
  missingLabels: string[];
  locale?: string;
}): string {
  const missingList = args.missingLabels.map((label) => `• ${label}`).join("\n");
  const name = args.displayName?.trim();
  if (args.locale?.startsWith("en")) {
    return `Hello${name ? `, ${name}` : ""}! `
      + `To move forward with *${args.caseLabel}*, we still need the following documents:\n\n`
      + `${missingList}\n\n`
      + `Please send them here on WhatsApp. Thank you!`;
  }
  return `Olá${name ? `, ${name}` : ""}! `
    + `Para dar andamento em *${args.caseLabel}*, ainda precisamos dos seguintes documentos:\n\n`
    + `${missingList}\n\n`
    + `Por favor, envie pelo WhatsApp. Obrigado!`;
}
