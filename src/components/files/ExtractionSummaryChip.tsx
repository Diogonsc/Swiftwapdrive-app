import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  buildExtractionSummary,
  categoryBadgeClass,
  isDocumentCategory,
  type DocumentCategory,
} from "@/lib/documentExtraction";
import { useTranslation } from "react-i18next";

interface ExtractionSummaryChipProps {
  category: string | null | undefined;
  extractedFields?: unknown;
  locale?: string;
  className?: string;
}

export function ExtractionSummaryChip({
  category,
  extractedFields,
  locale = "pt-BR",
  className,
}: ExtractionSummaryChipProps) {
  const { t } = useTranslation();

  if (!category || !isDocumentCategory(category)) return null;

  const summary = buildExtractionSummary(category, extractedFields, locale);
  const label = t(`files.documentCategories.${category}`);

  return (
    <Badge
      variant="outline"
      className={cn(
        "font-normal max-w-full truncate",
        categoryBadgeClass(category as DocumentCategory),
        className,
      )}
      title={summary ? `${label} · ${summary}` : label}
    >
      {summary ? `${label} · ${summary}` : label}
    </Badge>
  );
}
