import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ExtractionStatus } from "@/lib/documentExtraction";
import { Loader2 } from "@/lib/icons";
import { useTranslation } from "react-i18next";

interface ExtractionStatusBadgeProps {
  status: string | null | undefined;
  className?: string;
}

export function ExtractionStatusBadge({ status, className }: ExtractionStatusBadgeProps) {
  const { t } = useTranslation();

  if (!status || status === "completed" || status === "not_applicable") return null;

  const variants: Record<Exclude<ExtractionStatus, "completed" | "not_applicable">, string> = {
    pending: "bg-muted text-muted-foreground border-border",
    processing: "bg-primary/10 text-primary border-primary/20",
    failed: "bg-destructive/10 text-destructive border-destructive/20",
    low_confidence: "bg-amber-500/10 text-amber-700 border-amber-500/20 dark:text-amber-300",
  };

  const key = status as Exclude<ExtractionStatus, "completed" | "not_applicable">;
  if (!(key in variants)) return null;

  return (
    <Badge variant="outline" className={cn("font-normal gap-1", variants[key], className)}>
      {key === "processing" && <Loader2 className="h-3 w-3 animate-spin" />}
      {t(`files.extractionStatus.${key}`)}
    </Badge>
  );
}
