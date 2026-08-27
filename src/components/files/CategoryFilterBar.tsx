import { cn } from "@/lib/utils";
import {
  DOCUMENT_CATEGORIES,
  categoryBadgeClass,
  type DocumentCategory,
} from "@/lib/documentExtraction";
import { useTranslation } from "react-i18next";

interface CategoryFilterBarProps {
  counts: Record<string, number>;
  activeCategory: string;
  onSelect: (category: string) => void;
}

export function CategoryFilterBar({
  counts,
  activeCategory,
  onSelect,
}: CategoryFilterBarProps) {
  const { t } = useTranslation();
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);

  const pills: { key: string; label: string; count: number; className?: string }[] = [
    { key: "all", label: t("files.classification.allCategories"), count: total },
    ...DOCUMENT_CATEGORIES.map((cat) => ({
      key: cat,
      label: t(`files.documentCategories.${cat}`),
      count: counts[cat] ?? 0,
      className: categoryBadgeClass(cat as DocumentCategory),
    })),
  ];

  return (
    <div className="flex max-w-full gap-2 overflow-x-auto overscroll-x-contain pb-1 -mx-1 px-1 py-2">
      {pills.map((pill) => {
        const isActive = activeCategory === pill.key;
        return (
          <button
            key={pill.key}
            type="button"
            onClick={() => onSelect(pill.key)}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
              pill.className,
              isActive
                ? "ring-2 ring-primary ring-offset-2 ring-offset-background"
                : "opacity-80 hover:opacity-100",
              pill.key === "all" && "bg-muted text-muted-foreground border-border",
            )}
          >
            <span>{pill.label}</span>
            <span className="rounded-full bg-background/60 px-1.5 py-0.5 text-[10px] tabular-nums">
              {pill.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
