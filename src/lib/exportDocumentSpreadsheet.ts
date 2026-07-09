import * as XLSX from "xlsx";
import {
  buildExtractionSummary,
  formatCurrencyBRL,
  formatTransactionDate,
  parseContractFields,
  parseFinancialReceiptFields,
  parseInvoiceFields,
  parseProofOfResidenceFields,
  type DocumentCategory,
} from "@/lib/documentExtraction";

export type ExportableDocumentRow = {
  file_name: string | null;
  sender_name: string | null;
  sender_phone: string | null;
  processed_at: string | null;
  google_drive_url: string | null;
  document_category: string | null;
  extraction_status: string | null;
  extracted_fields: unknown;
};

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export function buildFinancialReceiptsCsv(
  rows: ExportableDocumentRow[],
  headers: string[],
  locale = "pt-BR",
): string {
  const lines = rows.map((row) => {
    const fields = parseFinancialReceiptFields(row.extracted_fields);
    const values = [
      formatTransactionDate(fields?.transaction_date, locale) ?? "",
      fields?.amount != null ? formatCurrencyBRL(fields.amount, locale) ?? "" : "",
      fields?.payee_name ?? "",
      fields?.payer_name ?? "",
      fields?.transaction_type ?? "",
      row.sender_name ?? row.sender_phone ?? "",
      row.file_name ?? "",
      row.google_drive_url ?? "",
      row.extraction_status ?? "",
    ];
    return values.map((v) => csvCell(v)).join(",");
  });

  return [headers.map(csvCell).join(","), ...lines].join("\n");
}

function rowToGenericCells(
  row: ExportableDocumentRow,
  headers: string[],
  categoryLabels: Record<string, string>,
  locale: string,
): string[] {
  const category = row.document_category ?? "";
  const summary = buildExtractionSummary(row.document_category, row.extracted_fields, locale) ?? "";

  const detailCells: string[] = [];
  if (category === "proof_of_residence") {
    const f = parseProofOfResidenceFields(row.extracted_fields);
    detailCells.push(
      f?.holder_name ?? "",
      formatTransactionDate(f?.issue_date, locale) ?? "",
      f?.issuer_name ?? "",
    );
  } else if (category === "contract") {
    const f = parseContractFields(row.extracted_fields);
    detailCells.push(
      f?.title ?? "",
      f?.party_names?.join(", ") ?? "",
      formatTransactionDate(f?.contract_date, locale) ?? "",
    );
  } else if (category === "invoice") {
    const f = parseInvoiceFields(row.extracted_fields);
    detailCells.push(
      f?.invoice_number ?? "",
      f?.amount != null ? formatCurrencyBRL(f.amount, locale) ?? "" : "",
      formatTransactionDate(f?.issue_date, locale) ?? "",
      f?.issuer_name ?? "",
    );
  }

  const base = [
    categoryLabels[category] ?? category,
    summary,
    row.sender_name ?? row.sender_phone ?? "",
    row.file_name ?? "",
    row.google_drive_url ?? "",
    row.extraction_status ?? "",
    row.processed_at
      ? new Intl.DateTimeFormat(locale, {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(row.processed_at))
      : "",
  ];

  return base.concat(detailCells).slice(0, headers.length);
}

export function buildGenericDocumentsCsv(
  rows: ExportableDocumentRow[],
  headers: string[],
  categoryLabels: Record<string, string>,
  locale = "pt-BR",
): string {
  const lines = rows.map((row) =>
    rowToGenericCells(row, headers, categoryLabels, locale).map(csvCell).join(",")
  );
  return [headers.map(csvCell).join(","), ...lines].join("\n");
}

export function downloadCsv(filename: string, content: string): void {
  const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" });
  triggerDownload(blob, filename);
}

export function downloadXlsx(filename: string, headers: string[], rows: string[][]): void {
  const sheetData = [headers, ...rows];
  const worksheet = XLSX.utils.aoa_to_sheet(sheetData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Documentos");
  const buffer = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  triggerDownload(blob, filename);
}

function triggerDownload(blob: Blob, filename: string): void {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", filename);
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function financialReceiptHeaders(t: (key: string) => string): string[] {
  return [
    t("files.export.columns.date"),
    t("files.export.columns.amount"),
    t("files.export.columns.payee"),
    t("files.export.columns.payer"),
    t("files.export.columns.type"),
    t("files.export.columns.sender"),
    t("files.export.columns.file"),
    t("files.export.columns.driveLink"),
    t("files.export.columns.status"),
  ];
}

export function genericDocumentHeaders(
  t: (key: string) => string,
  category?: DocumentCategory | "all",
): string[] {
  const base = [
    t("files.export.columns.category"),
    t("files.export.columns.summary"),
    t("files.export.columns.sender"),
    t("files.export.columns.file"),
    t("files.export.columns.driveLink"),
    t("files.export.columns.status"),
    t("files.export.columns.processedAt"),
  ];

  if (category === "proof_of_residence") {
    return base.concat([
      t("files.export.columns.holder"),
      t("files.export.columns.issueDate"),
      t("files.export.columns.issuer"),
    ]);
  }
  if (category === "contract") {
    return base.concat([
      t("files.export.columns.title"),
      t("files.export.columns.parties"),
      t("files.export.columns.contractDate"),
    ]);
  }
  if (category === "invoice") {
    return base.concat([
      t("files.export.columns.invoiceNumber"),
      t("files.export.columns.amount"),
      t("files.export.columns.issueDate"),
      t("files.export.columns.issuer"),
    ]);
  }

  return base;
}

export function rowsToSheetData(
  rows: ExportableDocumentRow[],
  headers: string[],
  categoryLabels: Record<string, string>,
  locale: string,
): string[][] {
  return rows.map((row) => rowToGenericCells(row, headers, categoryLabels, locale));
}

export function financialRowsToSheetData(
  rows: ExportableDocumentRow[],
  locale: string,
): string[][] {
  return rows.map((row) => {
    const fields = parseFinancialReceiptFields(row.extracted_fields);
    return [
      formatTransactionDate(fields?.transaction_date, locale) ?? "",
      fields?.amount != null ? formatCurrencyBRL(fields.amount, locale) ?? "" : "",
      fields?.payee_name ?? "",
      fields?.payer_name ?? "",
      fields?.transaction_type ?? "",
      row.sender_name ?? row.sender_phone ?? "",
      row.file_name ?? "",
      row.google_drive_url ?? "",
      row.extraction_status ?? "",
    ];
  });
}
