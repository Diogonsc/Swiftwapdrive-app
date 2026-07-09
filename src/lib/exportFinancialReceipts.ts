export {
  buildFinancialReceiptsCsv,
  downloadCsv,
  type ExportableDocumentRow,
} from "@/lib/exportDocumentSpreadsheet";

// Mantido para compatibilidade com imports antigos
export type ExportableReceiptRow = import("@/lib/exportDocumentSpreadsheet").ExportableDocumentRow;
