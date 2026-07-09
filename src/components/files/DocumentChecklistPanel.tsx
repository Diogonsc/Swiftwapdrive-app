import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import {
  DOCUMENT_CATEGORIES,
  type DocumentCategory,
  isDocumentCategory,
} from "@/lib/documentExtraction";
import { formatDisplayPhone, normalizeWaId } from "@/lib/phone";
import { Loader2, MessageCircle, Plus, Trash2 } from "@/lib/icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

export interface DocumentChecklist {
  id: string;
  sender_phone_normalized: string;
  sender_display_name: string | null;
  case_label: string;
  required_categories: DocumentCategory[];
  whatsapp_reminder_enabled: boolean;
  last_reminder_at: string | null;
}

interface DocumentChecklistPanelProps {
  receivedByPhone: Record<string, Set<string>>;
}

export function DocumentChecklistPanel({ receivedByPhone }: DocumentChecklistPanelProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [checklists, setChecklists] = useState<DocumentChecklist[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [caseLabel, setCaseLabel] = useState("Padrão");
  const [selectedCategories, setSelectedCategories] = useState<DocumentCategory[]>([
    "identification",
    "proof_of_residence",
    "financial_receipt",
  ]);

  const loadChecklists = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from("contact_document_checklists")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      setChecklists((data as DocumentChecklist[]) ?? []);
    } catch (err) {
      console.error(err);
      toast.error(t("files.checklist.loadError"));
    } finally {
      setIsLoading(false);
    }
  }, [user, t]);

  useEffect(() => {
    loadChecklists();
  }, [loadChecklists]);

  const toggleCategory = (cat: DocumentCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
    );
  };

  const handleCreate = async () => {
    if (!user) return;
    const normalized = normalizeWaId(phone);
    if (normalized.length < 8) {
      toast.error(t("files.checklist.invalidPhone"));
      return;
    }
    if (selectedCategories.length === 0) {
      toast.error(t("files.checklist.noCategories"));
      return;
    }
    setIsSaving(true);
    try {
      const { error } = await supabase.from("contact_document_checklists").insert({
        user_id: user.id,
        sender_phone_normalized: normalized,
        sender_display_name: displayName.trim() || null,
        case_label: caseLabel.trim() || "Padrão",
        required_categories: selectedCategories,
      });
      if (error) throw error;
      toast.success(t("files.checklist.created"));
      setPhone("");
      setDisplayName("");
      await loadChecklists();
    } catch (err) {
      console.error(err);
      toast.error(t("files.checklist.saveError"));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from("contact_document_checklists").delete().eq("id", id);
    if (error) {
      toast.error(t("files.checklist.saveError"));
      return;
    }
    await loadChecklists();
  };

  const handleSendReminder = async (id: string) => {
    setSendingId(id);
    try {
      const { data, error } = await supabase.functions.invoke("send-checklist-reminder", {
        body: { checklistId: id },
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.message || "Erro");
      if (data.missing?.length === 0) {
        toast.info(t("files.checklist.allComplete"));
      } else {
        toast.success(t("files.checklist.reminderSent"));
      }
      await loadChecklists();
    } catch (err) {
      console.error(err);
      toast.error(String(err));
    } finally {
      setSendingId(null);
    }
  };

  const enriched = useMemo(() => {
    return checklists.map((cl) => {
      const received = receivedByPhone[cl.sender_phone_normalized] ?? new Set<string>();
      const missing = cl.required_categories.filter((c) => !received.has(c));
      return { ...cl, missing, receivedCount: cl.required_categories.length - missing.length };
    });
  }, [checklists, receivedByPhone]);

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>{t("files.checklist.title")}</CardTitle>
        <CardDescription>{t("files.checklist.subtitle")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-2">
            <Label>{t("files.checklist.phone")}</Label>
            <Input
              value={phone}
              onChange={(e) => setPhone(normalizeWaId(e.target.value))}
              placeholder="5511999999999"
            />
          </div>
          <div className="space-y-2">
            <Label>{t("files.checklist.displayName")}</Label>
            <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>{t("files.checklist.caseLabel")}</Label>
            <Input value={caseLabel} onChange={(e) => setCaseLabel(e.target.value)} />
          </div>
        </div>

        <div className="space-y-2">
          <Label>{t("files.checklist.requiredDocs")}</Label>
          <div className="flex flex-wrap gap-3">
            {DOCUMENT_CATEGORIES.filter((c) => c !== "other").map((cat) => (
              <label key={cat} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={selectedCategories.includes(cat)}
                  onCheckedChange={() => toggleCategory(cat)}
                />
                {t(`files.documentCategories.${cat}`)}
              </label>
            ))}
          </div>
        </div>

        <Button onClick={handleCreate} disabled={isSaving}>
          {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
          {t("files.checklist.add")}
        </Button>

        {isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : enriched.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("files.checklist.empty")}</p>
        ) : (
          <div className="space-y-3">
            {enriched.map((cl) => (
              <div key={cl.id} className="rounded-lg border p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      {cl.sender_display_name || formatDisplayPhone(cl.sender_phone_normalized)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDisplayPhone(cl.sender_phone_normalized)} · {cl.case_label}
                    </p>
                  </div>
                  <Badge variant="outline">
                    {cl.receivedCount}/{cl.required_categories.length} {t("files.checklist.received")}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {cl.required_categories.map((cat) => {
                    const done = !cl.missing.includes(cat);
                    return (
                      <Badge
                        key={cat}
                        variant="outline"
                        className={done
                          ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/20"
                          : "bg-amber-500/10 text-amber-700 border-amber-500/20"}
                      >
                        {t(`files.documentCategories.${cat}`)}
                      </Badge>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={sendingId === cl.id || cl.missing.length === 0}
                    onClick={() => handleSendReminder(cl.id)}
                  >
                    {sendingId === cl.id
                      ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      : <MessageCircle className="mr-2 h-4 w-4" />}
                    {t("files.checklist.sendReminder")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => handleDelete(cl.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function buildReceivedByPhone(
  files: { sender_phone?: string | null; document_category?: string | null }[],
): Record<string, Set<string>> {
  const map: Record<string, Set<string>> = {};
  for (const file of files) {
    if (!file.sender_phone || !file.document_category || !isDocumentCategory(file.document_category)) {
      continue;
    }
    const key = normalizeWaId(file.sender_phone);
    if (!map[key]) map[key] = new Set();
    map[key].add(file.document_category);
  }
  return map;
}
