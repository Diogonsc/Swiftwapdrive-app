import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DOCUMENT_CATEGORIES, type DocumentCategory } from "@/lib/documentExtraction";
import { Plus, Trash2 } from "@/lib/icons";
import type { ChecklistItem, MissingDocCategory } from "@/lib/missingDocs";

/**
 * Editor dos itens de um checklist/modelo (Etapa 3): rótulo livre,
 * categoria classificada que fecha o item e, para documento
 * específico, palavra-chave exigida no nome/campos extraídos.
 */
interface ChecklistItemEditorProps {
  items: ChecklistItem[];
  onChange: (items: ChecklistItem[]) => void;
}

export function ChecklistItemEditor({ items, onChange }: ChecklistItemEditorProps) {
  const { t } = useTranslation();

  const update = (index: number, patch: Partial<ChecklistItem>) => {
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const addItem = () => {
    onChange([
      ...items,
      {
        key: `item_${Date.now().toString(36)}`,
        label: "",
        categories: ["other"],
        matchMode: "category",
        keywords: [],
      },
    ]);
  };

  return (
    <div className="space-y-3">
      <Label>{t("clients.missingDocs.itemsTitle")}</Label>
      {items.map((item, index) => (
        <div key={item.key} className="space-y-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={item.label}
              onChange={(e) => update(index, { label: e.target.value })}
              placeholder={t("clients.missingDocs.itemLabel")}
              className="min-w-40 flex-1"
            />
            <Select
              value={item.categories[0] ?? "other"}
              onValueChange={(value) =>
                update(index, { categories: [value as MissingDocCategory] })}
            >
              <SelectTrigger className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DOCUMENT_CATEGORIES.map((category: DocumentCategory) => (
                  <SelectItem key={category} value={category}>
                    {t(`files.documentCategories.${category}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => onChange(items.filter((_, i) => i !== index))}
              aria-label={t("clients.missingDocs.removeItem")}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
          {item.categories.length > 1 && (
            <p className="text-xs text-muted-foreground">
              {t("clients.missingDocs.alsoCategories", {
                categories: item.categories.slice(1)
                  .map((category) => t(`files.documentCategories.${category}`))
                  .join(", "),
              })}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Checkbox
                checked={item.matchMode === "keyword"}
                onCheckedChange={(checked) =>
                  update(index, { matchMode: checked === true ? "keyword" : "category" })}
              />
              {t("clients.missingDocs.keywordMode")}
            </label>
            {item.matchMode === "keyword" && (
              <Input
                value={item.keywords.join(", ")}
                onChange={(e) => update(index, {
                  keywords: e.target.value.split(",").map((k) => k.trim()).filter(Boolean),
                })}
                placeholder={t("clients.missingDocs.keywordsPlaceholder")}
                className="h-8 min-w-40 flex-1 text-xs"
              />
            )}
          </div>
          {item.matchMode === "keyword" && (
            <p className="text-xs text-muted-foreground">
              {t("clients.missingDocs.keywordModeHint")}
            </p>
          )}
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" onClick={addItem}>
        <Plus className="mr-2 h-4 w-4" />
        {t("clients.missingDocs.addItem")}
      </Button>
    </div>
  );
}
