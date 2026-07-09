export type DocumentCategory =
  | "identification"
  | "financial_receipt"
  | "proof_of_residence"
  | "contract"
  | "invoice"
  | "other";

export type ExtractionStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed"
  | "low_confidence"
  | "not_applicable";

export type FinancialReceiptFields = {
  amount?: number | null;
  currency?: string | null;
  transaction_date?: string | null;
  payee_name?: string | null;
  payer_name?: string | null;
  transaction_type?: string | null;
};

export type ProofOfResidenceFields = {
  holder_name?: string | null;
  issue_date?: string | null;
  issuer_name?: string | null;
};

export type ContractFields = {
  title?: string | null;
  party_names?: string[] | null;
  contract_date?: string | null;
};

export type InvoiceFields = {
  invoice_number?: string | null;
  amount?: number | null;
  currency?: string | null;
  issue_date?: string | null;
  issuer_name?: string | null;
};

export const DOCUMENT_CATEGORIES: DocumentCategory[] = [
  "identification",
  "financial_receipt",
  "proof_of_residence",
  "contract",
  "invoice",
  "other",
];

export function isDocumentCategory(value: string | null | undefined): value is DocumentCategory {
  return DOCUMENT_CATEGORIES.includes(value as DocumentCategory);
}

export function categoryBadgeClass(category: DocumentCategory): string {
  const map: Record<DocumentCategory, string> = {
    identification: "bg-sky-500/10 text-sky-700 border-sky-500/20 dark:text-sky-300",
    financial_receipt: "bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-300",
    proof_of_residence: "bg-amber-500/10 text-amber-700 border-amber-500/20 dark:text-amber-300",
    contract: "bg-violet-500/10 text-violet-700 border-violet-500/20 dark:text-violet-300",
    invoice: "bg-rose-500/10 text-rose-700 border-rose-500/20 dark:text-rose-300",
    other: "bg-muted text-muted-foreground border-border",
  };
  return map[category];
}

export function parseFinancialReceiptFields(raw: unknown): FinancialReceiptFields | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const amount = obj.amount != null ? Number(obj.amount) : null;
  return {
    amount: amount != null && Number.isFinite(amount) ? amount : null,
    currency: typeof obj.currency === "string" ? obj.currency : "BRL",
    transaction_date: typeof obj.transaction_date === "string" ? obj.transaction_date : null,
    payee_name: typeof obj.payee_name === "string" ? obj.payee_name : null,
    payer_name: typeof obj.payer_name === "string" ? obj.payer_name : null,
    transaction_type: typeof obj.transaction_type === "string" ? obj.transaction_type : null,
  };
}

export function parseProofOfResidenceFields(raw: unknown): ProofOfResidenceFields | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  return {
    holder_name: typeof obj.holder_name === "string" ? obj.holder_name : null,
    issue_date: typeof obj.issue_date === "string" ? obj.issue_date : null,
    issuer_name: typeof obj.issuer_name === "string" ? obj.issuer_name : null,
  };
}

export function parseContractFields(raw: unknown): ContractFields | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const parties = Array.isArray(obj.party_names)
    ? obj.party_names.filter((p): p is string => typeof p === "string")
    : null;
  return {
    title: typeof obj.title === "string" ? obj.title : null,
    party_names: parties,
    contract_date: typeof obj.contract_date === "string" ? obj.contract_date : null,
  };
}

export function parseInvoiceFields(raw: unknown): InvoiceFields | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const amount = obj.amount != null ? Number(obj.amount) : null;
  return {
    invoice_number: typeof obj.invoice_number === "string" ? obj.invoice_number : null,
    amount: amount != null && Number.isFinite(amount) ? amount : null,
    currency: typeof obj.currency === "string" ? obj.currency : "BRL",
    issue_date: typeof obj.issue_date === "string" ? obj.issue_date : null,
    issuer_name: typeof obj.issuer_name === "string" ? obj.issuer_name : null,
  };
}

export function parseExtractedFields(
  category: string | null | undefined,
  raw: unknown,
) {
  switch (category) {
    case "financial_receipt":
      return parseFinancialReceiptFields(raw);
    case "proof_of_residence":
      return parseProofOfResidenceFields(raw);
    case "contract":
      return parseContractFields(raw);
    case "invoice":
      return parseInvoiceFields(raw);
    default:
      return null;
  }
}

export function formatCurrencyBRL(
  amount: number | null | undefined,
  locale = "pt-BR",
): string | null {
  if (amount == null || !Number.isFinite(amount)) return null;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "BRL",
  }).format(amount);
}

export function formatTransactionDate(
  isoDate: string | null | undefined,
  locale = "pt-BR",
): string | null {
  if (!isoDate) return null;
  const parsed = new Date(isoDate.includes("T") ? isoDate : `${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parsed);
}

export function buildFinancialReceiptSummary(
  fields: FinancialReceiptFields | null | undefined,
  locale = "pt-BR",
): string | null {
  if (!fields) return null;
  const parts: string[] = [];
  const amount = formatCurrencyBRL(fields.amount, locale);
  const date = formatTransactionDate(fields.transaction_date, locale);
  if (amount) parts.push(amount);
  if (date) parts.push(date);
  if (fields.payee_name?.trim()) parts.push(fields.payee_name.trim());
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function buildExtractionSummary(
  category: string | null | undefined,
  extracted_fields: unknown,
  locale = "pt-BR",
): string | null {
  if (!category) return null;

  if (category === "financial_receipt") {
    return buildFinancialReceiptSummary(parseFinancialReceiptFields(extracted_fields), locale);
  }

  if (category === "proof_of_residence") {
    const f = parseProofOfResidenceFields(extracted_fields);
    if (!f) return null;
    const parts = [
      f.holder_name,
      formatTransactionDate(f.issue_date, locale),
      f.issuer_name,
    ].filter(Boolean);
    return parts.length ? parts.join(" · ") : null;
  }

  if (category === "contract") {
    const f = parseContractFields(extracted_fields);
    if (!f) return null;
    const parts = [
      f.title,
      f.party_names?.slice(0, 2).join(", "),
      formatTransactionDate(f.contract_date, locale),
    ].filter(Boolean);
    return parts.length ? parts.join(" · ") : null;
  }

  if (category === "invoice") {
    const f = parseInvoiceFields(extracted_fields);
    if (!f) return null;
    const parts = [
      f.invoice_number ? `#${f.invoice_number}` : null,
      formatCurrencyBRL(f.amount, locale),
      formatTransactionDate(f.issue_date, locale),
      f.issuer_name,
    ].filter(Boolean);
    return parts.length ? parts.join(" · ") : null;
  }

  return null;
}

export function matchesFileSearch(
  file: {
    file_name?: string | null;
    sender_name?: string | null;
    sender_phone?: string | null;
    document_category?: string | null;
    extracted_fields?: unknown;
  },
  query: string,
): boolean {
  const q = query.toLowerCase();
  const fields = parseExtractedFields(file.document_category, file.extracted_fields);
  const fieldBlob = fields ? JSON.stringify(fields).toLowerCase() : "";
  const haystack = [
    file.file_name,
    file.sender_name,
    file.sender_phone,
    fieldBlob,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

export function canReprocessExtraction(status: string | null | undefined): boolean {
  return status === "failed" || status === "low_confidence" || status === "pending";
}
