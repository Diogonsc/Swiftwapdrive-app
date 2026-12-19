/**
 * Lógica pura da Etapa 1 (organizador): nome padronizado, pasta do cliente
 * e decisão de revisão. Sem dependências — testável no Vitest e reusável
 * nas Edge Functions.
 */

export type OrganizerNamePattern =
  | "date_type_client"
  | "client_type_date"
  | "type_client_date";

export const ORGANIZER_CONFIDENCE_THRESHOLD = 0.7;

const CATEGORY_LABELS: Record<string, string> = {
  identification: "identificacao",
  financial_receipt: "comprovante",
  proof_of_residence: "comprovante-residencia",
  contract: "contrato",
  invoice: "nota-fiscal",
  other: "documento",
};

export function slugifyName(value: string): string {
  const slug = value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug || "cliente";
}

export function categoryLabel(category: string | null | undefined): string {
  return CATEGORY_LABELS[category ?? ""] ?? "documento";
}

export function fileExtension(fileName: string | null | undefined, mimeType?: string | null): string {
  const fromName = fileName?.match(/\.([A-Za-z0-9]{1,10})$/)?.[1]?.toLowerCase();
  if (fromName) return fromName;
  const mimeMap: Record<string, string> = {
    "application/pdf": "pdf",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };
  return mimeMap[mimeType ?? ""] ?? "bin";
}

export interface OrganizedNameInput {
  receivedAt: string; // ISO
  category: string | null | undefined;
  clientName: string;
  originalFileName?: string | null;
  mimeType?: string | null;
  pattern?: OrganizerNamePattern;
}

export function buildOrganizedFileName(input: OrganizedNameInput): string {
  const date = input.receivedAt.slice(0, 10); // YYYY-MM-DD
  const type = categoryLabel(input.category);
  const client = slugifyName(input.clientName);
  const ext = fileExtension(input.originalFileName, input.mimeType);
  const parts: Record<OrganizerNamePattern, string[]> = {
    date_type_client: [date, type, client],
    client_type_date: [client, type, date],
    type_client_date: [type, client, date],
  };
  return `${parts[input.pattern ?? "date_type_client"].join("_")}.${ext}`;
}

/** Pasta do cliente dentro da raiz já existente no Drive. */
export function clientFolderPath(clientName: string): string[] {
  return ["Clientes", clientName.trim() || "Cliente", "Documentos"];
}

export type OrganizerDecision = "organize" | "pending_review" | "skip";

export function decideOrganization(args: {
  organizerEnabled: boolean;
  confidenceScore: number | null | undefined;
  alreadyOrganized: boolean;
}): OrganizerDecision {
  if (!args.organizerEnabled || args.alreadyOrganized) return "skip";
  if (args.confidenceScore == null || args.confidenceScore < ORGANIZER_CONFIDENCE_THRESHOLD) {
    return "pending_review";
  }
  return "organize";
}

/** Normaliza telefone para casar contato nomeado (só dígitos). */
export function normalizePhone(phone: string | null | undefined): string {
  return (phone ?? "").replace(/\D/g, "");
}
