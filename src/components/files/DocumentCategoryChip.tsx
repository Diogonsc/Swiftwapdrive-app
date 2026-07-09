import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  categoryBadgeClass,
  isDocumentCategory,
  type DocumentCategory,
} from "@/lib/documentExtraction";
import { useTranslation } from "react-i18next";

interface DocumentCategoryChipProps {
  category: string | null | undefined;
  className?: string;
}

export function DocumentCategoryChip({ category, className }: DocumentCategoryChipProps) {
  const { t } = useTranslation();

  if (!category || !isDocumentCategory(category)) return null;

  return (
    <Badge
      variant="outline"
      className={cn(
        "font-normal",
        categoryBadgeClass(category as DocumentCategory),
        className,
      )}
    >
      {t(`files.documentCategories.${category}`)}
    </Badge>
  );
}
