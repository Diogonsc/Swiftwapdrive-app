/**
 * Etapa 2 — busca e resumo por cliente (lógica pura, sem IA generativa).
 *
 * Agrupa documentos por cliente: contato nomeado (tabela `contacts`,
 * migration 044) quando existe; senão cai para telefone/remetente do
 * próprio arquivo. Resumo semanal é consulta + template (contagens).
 */

export interface ClientDocument {
  id: string;
  file_name: string | null;
  file_type: string;
  sender_name: string | null;
  sender_phone: string | null;
  received_at: string | null;
  processed_at: string | null;
  google_drive_url: string | null;
  document_category: string | null;
  extraction_status: string | null;
  organizer_status?: string | null;
  confidence_score?: number | null;
  extracted_fields?: unknown;
}

export interface NamedContact {
  sender_phone_normalized: string;
  display_name: string;
}

export interface ClientGroup {
  /** Chave estável p/ URL: telefone normalizado, ou `name:<slug>`, ou `unknown`. */
  key: string;
  displayName: string;
  phone: string | null;
  isNamedContact: boolean;
  documents: ClientDocument[];
  totalDocuments: number;
  categoryCounts: Record<string, number>;
  pendingReviewCount: number;
  lastDocumentAt: string | null;
}

export interface WeeklySummary {
  windowStart: string;
  windowEnd: string;
  totalDocuments: number;
  /** Documentos da semana por cliente, maior primeiro. */
  byClient: { key: string; displayName: string; count: number }[];
  categoryCounts: Record<string, number>;
  /** Pendentes de revisão no conjunto carregado (não só na semana). */
  pendingReviewCount: number;
}

export function normalizePhoneKey(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\D/g, "").slice(0, 15);
}

/** Minúsculas sem acento, para busca tolerante ("joao" acha "João"). */
export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function slugify(value: string): string {
  return normalizeSearchText(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function documentDate(doc: ClientDocument): string | null {
  return doc.received_at ?? doc.processed_at ?? null;
}

/** Pendente de revisão: fila do organizador (Etapa 1) ou baixa confiança. */
export function isPendingReview(doc: ClientDocument): boolean {
  return doc.organizer_status === "pending_review"
    || doc.extraction_status === "low_confidence";
}

function clientKeyFor(doc: ClientDocument): string {
  const phone = normalizePhoneKey(doc.sender_phone);
  if (phone.length >= 8) return phone;
  const name = doc.sender_name?.trim();
  if (name) return `name:${slugify(name)}`;
  return "unknown";
}

export function groupDocumentsByClient(
  documents: ClientDocument[],
  contacts: NamedContact[],
): ClientGroup[] {
  const contactByPhone = new Map<string, string>();
  for (const contact of contacts) {
    const phone = normalizePhoneKey(contact.sender_phone_normalized);
    if (phone && contact.display_name?.trim()) {
      contactByPhone.set(phone, contact.display_name.trim());
    }
  }

  const groups = new Map<string, ClientGroup>();
  for (const doc of documents) {
    const key = clientKeyFor(doc);
    let group = groups.get(key);
    if (!group) {
      const phone = key.startsWith("name:") || key === "unknown" ? null : key;
      const named = phone ? contactByPhone.get(phone) : undefined;
      group = {
        key,
        displayName: named ?? doc.sender_name?.trim() ?? phone ?? "",
        phone,
        isNamedContact: Boolean(named),
        documents: [],
        totalDocuments: 0,
        categoryCounts: {},
        pendingReviewCount: 0,
        lastDocumentAt: null,
      };
      groups.set(key, group);
    }
    // Nome do contato nomeado vence; senão primeiro nome de remetente visto.
    if (!group.isNamedContact && doc.sender_name?.trim()
      && (group.displayName === group.phone || !group.displayName)) {
      group.displayName = doc.sender_name.trim();
    }
    group.documents.push(doc);
  }

  for (const group of groups.values()) {
    group.documents.sort((a, b) =>
      (documentDate(b) ?? "").localeCompare(documentDate(a) ?? ""));
    group.totalDocuments = group.documents.length;
    group.lastDocumentAt = documentDate(group.documents[0]) ?? null;
    for (const doc of group.documents) {
      if (doc.document_category) {
        group.categoryCounts[doc.document_category] =
          (group.categoryCounts[doc.document_category] ?? 0) + 1;
      }
      if (isPendingReview(doc)) group.pendingReviewCount += 1;
    }
  }

  return [...groups.values()].sort((a, b) =>
    (b.lastDocumentAt ?? "").localeCompare(a.lastDocumentAt ?? ""));
}

/** Agrupa documentos do cliente por categoria, mantendo ordem de recência. */
export function groupDocumentsByCategory(
  documents: ClientDocument[],
): { category: string | null; documents: ClientDocument[] }[] {
  const byCategory = new Map<string | null, ClientDocument[]>();
  for (const doc of documents) {
    const category = doc.document_category ?? null;
    const list = byCategory.get(category) ?? [];
    list.push(doc);
    byCategory.set(category, list);
  }
  return [...byCategory.entries()]
    .map(([category, docs]) => ({ category, documents: docs }))
    .sort((a, b) => {
      if (a.category === null) return 1;
      if (b.category === null) return -1;
      return b.documents.length - a.documents.length;
    });
}

export function buildWeeklySummary(
  documents: ClientDocument[],
  contacts: NamedContact[],
  now: Date = new Date(),
): WeeklySummary {
  const windowEnd = now;
  const windowStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const inWindow = documents.filter((doc) => {
    const date = documentDate(doc);
    if (!date) return false;
    const time = new Date(date).getTime();
    return Number.isFinite(time) && time >= windowStart.getTime() && time <= windowEnd.getTime();
  });

  const groups = groupDocumentsByClient(inWindow, contacts);
  const categoryCounts: Record<string, number> = {};
  for (const doc of inWindow) {
    if (doc.document_category) {
      categoryCounts[doc.document_category] = (categoryCounts[doc.document_category] ?? 0) + 1;
    }
  }

  return {
    windowStart: windowStart.toISOString(),
    windowEnd: windowEnd.toISOString(),
    totalDocuments: inWindow.length,
    byClient: groups
      .map((g) => ({ key: g.key, displayName: g.displayName, count: g.totalDocuments }))
      .sort((a, b) => b.count - a.count),
    categoryCounts,
    pendingReviewCount: documents.filter(isPendingReview).length,
  };
}

/** Achata valores de `extracted_fields` (nome, valor, data...) p/ busca. */
export function extractedFieldsSearchText(raw: unknown): string {
  const parts: string[] = [];
  const visit = (value: unknown) => {
    if (value == null) return;
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (typeof value === "object") { Object.values(value).forEach(visit); return; }
    if (typeof value === "number") {
      parts.push(String(value));
      // Valor em formato pt-BR: 1500.5 -> "1500,50" e "1.500,50".
      parts.push(value.toFixed(2).replace(".", ","));
      parts.push(value.toLocaleString("pt-BR", {
        minimumFractionDigits: 2, maximumFractionDigits: 2,
      }));
      return;
    }
    const text = String(value);
    parts.push(text);
    // Data ISO (2026-12-19) também buscável como 19/12/2026.
    const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) parts.push(`${iso[3]}/${iso[2]}/${iso[1]}`);
  };
  visit(raw);
  return parts.join(" ");
}

/**
 * Busca por conteúdo: nome do arquivo, remetente, telefone e campos
 * extraídos. Sem acento/caixa; vários termos = todos precisam casar.
 */
export function matchesDocumentSearch(
  doc: {
    file_name?: string | null;
    sender_name?: string | null;
    sender_phone?: string | null;
    extracted_fields?: unknown;
  },
  query: string,
  extraText?: string | null,
): boolean {
  const tokens = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = normalizeSearchText([
    doc.file_name ?? "",
    doc.sender_name ?? "",
    doc.sender_phone ?? "",
    normalizePhoneKey(doc.sender_phone),
    extraText ?? "",
    extractedFieldsSearchText(doc.extracted_fields),
  ].join(" "));
  return tokens.every((token) => haystack.includes(token));
}
