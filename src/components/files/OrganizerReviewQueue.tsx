import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

const CATEGORIES = [
  ["identification", "categoryIdentification"],
  ["financial_receipt", "categoryFinancialReceipt"],
  ["proof_of_residence", "categoryProofOfResidence"],
  ["contract", "categoryContract"],
  ["invoice", "categoryInvoice"],
  ["other", "categoryOther"],
] as const;

interface PendingFile {
  id: string;
  file_name: string | null;
  sender_name: string | null;
  sender_phone: string | null;
  document_category: string | null;
}

/** Fila de revisão da Etapa 1: baixa confiança, 1 clique confirma e organiza. */
export function OrganizerReviewQueue({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [choices, setChoices] = useState<Record<string, { category: string; clientName: string }>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data: settings } = await supabase
      .from("user_settings").select("organizer_enabled").eq("user_id", userId).maybeSingle();
    if (!settings?.organizer_enabled) { setFiles([]); return; }
    const { data } = await supabase.from("media_files")
      .select("id, file_name, sender_name, sender_phone, document_category")
      .eq("user_id", userId).eq("organizer_status", "pending_review")
      .order("received_at", { ascending: false }).limit(50);
    setFiles((data as PendingFile[]) ?? []);
  }, [userId]);

  useEffect(() => { void load(); }, [load]);

  if (files.length === 0) return null;

  const confirm = async (file: PendingFile) => {
    const choice = choices[file.id] ?? {
      category: file.document_category ?? "other",
      clientName: file.sender_name ?? "",
    };
    setBusyId(file.id);
    try {
      const phone = (file.sender_phone ?? "").replace(/\D/g, "");
      if (phone && choice.clientName.trim()) {
        await supabase.from("contacts").upsert(
          { user_id: userId, sender_phone_normalized: phone, display_name: choice.clientName.trim() },
          { onConflict: "user_id,sender_phone_normalized" },
        );
      }
      const { data, error } = await supabase.functions.invoke("organize-media", {
        body: { media_file_id: file.id, confirmed_category: choice.category },
      });
      if (error || !data?.success) throw error ?? new Error(data?.message ?? "organize failed");
      toast.success(t("settings.general.organizer.confirmedToast"));
      await load();
    } catch (err) {
      console.error(err);
      toast.error(t("settings.toast.saveError"));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("settings.general.organizer.reviewTitle")}</CardTitle>
        <CardDescription>{t("settings.general.organizer.reviewSubtitle")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {files.map((file) => {
          const choice = choices[file.id] ?? {
            category: file.document_category ?? "other",
            clientName: file.sender_name ?? "",
          };
          const set = (patch: Partial<typeof choice>) =>
            setChoices((prev) => ({ ...prev, [file.id]: { ...choice, ...patch } }));
          return (
            <div key={file.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
              <span className="min-w-40 flex-1 truncate text-sm">{file.file_name ?? file.id}</span>
              <Input
                className="w-44"
                placeholder={t("settings.general.organizer.clientName")}
                value={choice.clientName}
                onChange={(e) => set({ clientName: e.target.value })}
              />
              <Select value={choice.category} onValueChange={(v) => set({ category: v })}>
                <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map(([value, key]) => (
                    <SelectItem key={value} value={value}>
                      {t(`settings.general.organizer.${key}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button size="sm" disabled={busyId === file.id} onClick={() => void confirm(file)}>
                {t("settings.general.organizer.confirm")}
              </Button>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
