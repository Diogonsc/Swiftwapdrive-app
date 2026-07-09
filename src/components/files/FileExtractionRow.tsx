import { DocumentCategoryChip } from "@/components/files/DocumentCategoryChip";
import { ExtractionStatusBadge } from "@/components/files/ExtractionStatusBadge";
import { MediaTypeIcon } from "@/components/media/MediaTypeIcon";
import { Button } from "@/components/ui/button";
import {
  buildExtractionSummary,
  canReprocessExtraction,
} from "@/lib/documentExtraction";
import { ExternalLink, Loader2, RotateCcw } from "@/lib/icons";
import { useTranslation } from "react-i18next";

export interface FileExtractionRowData {
  id: string;
  file_name: string | null;
  file_type: string;
  sender_name: string | null;
  sender_phone: string | null;
  processed_at: string | null;
  google_drive_url: string | null;
  document_category: string | null;
  extraction_status: string | null;
  confidence_score?: number | null;
  extracted_fields?: unknown;
}

interface FileExtractionRowProps {
  file: FileExtractionRowData;
  formattedDate: string;
  locale: string;
  onReprocess?: (mediaFileId: string) => void;
  reprocessingId?: string | null;
}

export function FileExtractionRow({
  file,
  formattedDate,
  locale,
  onReprocess,
  reprocessingId,
}: FileExtractionRowProps) {
  const { t } = useTranslation();
  const summary = buildExtractionSummary(file.document_category, file.extracted_fields, locale);
  const showReprocess = onReprocess && canReprocessExtraction(file.extraction_status);

  const confidenceLabel = file.confidence_score != null && file.extraction_status === "low_confidence"
    ? t("files.classification.confidence", {
        value: Math.round(file.confidence_score * 100),
      })
    : null;

  return (
    <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between hover:bg-muted/30 transition-colors">
      <div className="flex min-w-0 items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted">
          <MediaTypeIcon type={file.file_type as "image" | "video" | "audio" | "document"} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-medium text-foreground max-w-full">
              {file.file_name ?? t("files.classification.unnamed")}
            </p>
            <DocumentCategoryChip category={file.document_category} />
            <ExtractionStatusBadge status={file.extraction_status} />
          </div>

          {summary && (
            <p className="mt-1 text-sm font-medium text-foreground/90">{summary}</p>
          )}

          <p className="mt-1 text-xs text-muted-foreground">
            {(file.sender_name || file.sender_phone || "—")} · {formattedDate}
            {confidenceLabel && (
              <span className="text-amber-600 dark:text-amber-400"> · {confidenceLabel}</span>
            )}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 gap-2 self-start sm:self-center">
        {showReprocess && (
          <Button
            variant="outline"
            size="sm"
            disabled={reprocessingId === file.id}
            onClick={() => onReprocess(file.id)}
          >
            {reprocessingId === file.id
              ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              : <RotateCcw className="mr-2 h-4 w-4" />}
            {t("files.classification.reprocess")}
          </Button>
        )}
        {file.google_drive_url && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.open(file.google_drive_url!, "_blank")}
          >
            <ExternalLink className="mr-2 h-4 w-4" />
            {t("files.openInDrive")}
          </Button>
        )}
      </div>
    </div>
  );
}
