import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { AlertTriangle, Loader2, MessageCircle } from "@/lib/icons";

/**
 * Etapa 3 — cobrança ao cliente somente com aprovação explícita:
 * busca a prévia (itens faltantes + texto + janela de 24h), o
 * profissional vê/edita o texto e só então confirma o envio.
 * Fora da janela de 24h, texto livre é bloqueado pelo servidor;
 * template aprovado exige aprovação separada neste diálogo.
 */

interface ReminderPreview {
  missing: string[];
  complete: boolean;
  messageText: string;
  window: { open: boolean; lastInboundAt: string | null; expiresAt: string | null };
  requiresTemplate: boolean;
  templateConfigured: boolean;
}

interface ReminderConfirmDialogProps {
  checklistId: string | null;
  clientName: string;
  caseLabel: string;
  onClose: () => void;
  onSent: () => void;
}

async function invokeReminder(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("send-checklist-reminder", { body });
  if (error) {
    // FunctionsHttpError: o corpo JSON traz code/message do servidor.
    const context = (error as { context?: Response }).context;
    if (context) {
      const payload = await context.clone().json().catch(() => null) as
        | { code?: string; message?: string }
        | null;
      if (payload?.message) {
        const err = new Error(payload.message) as Error & { code?: string };
        err.code = payload.code;
        throw err;
      }
    }
    throw error;
  }
  return data as Record<string, unknown>;
}

export function ReminderConfirmDialog({
  checklistId,
  clientName,
  caseLabel,
  onClose,
  onSent,
}: ReminderConfirmDialogProps) {
  const { t, i18n } = useTranslation();
  const [preview, setPreview] = useState<ReminderPreview | null>(null);
  const [messageText, setMessageText] = useState("");
  const [approveTemplate, setApproveTemplate] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);

  const loadPreview = useCallback(async () => {
    if (!checklistId) return;
    setIsLoading(true);
    setPreview(null);
    setApproveTemplate(false);
    try {
      const data = await invokeReminder({
        checklistId,
        mode: "preview",
        locale: i18n.language,
      });
      const loaded = data as unknown as ReminderPreview;
      setPreview(loaded);
      setMessageText(loaded.messageText ?? "");
    } catch (err) {
      console.error(err);
      toast.error(t("clients.missingDocs.reminderDialog.previewError"));
      onClose();
    } finally {
      setIsLoading(false);
    }
  }, [checklistId, i18n.language, onClose, t]);

  useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  const handleSend = async () => {
    if (!checklistId || !preview) return;
    setIsSending(true);
    try {
      const data = await invokeReminder({
        checklistId,
        mode: "send",
        locale: i18n.language,
        approvedText: messageText,
        approvedTemplateSend: approveTemplate,
      });
      if (data.complete || (Array.isArray(data.missing) && data.missing.length === 0)) {
        toast.info(t("clients.missingDocs.reminderDialog.noMissing"));
      } else {
        toast.success(t("clients.missingDocs.reminderDialog.sent"));
      }
      onSent();
      onClose();
    } catch (err) {
      console.error(err);
      const code = (err as { code?: string }).code;
      toast.error(
        code === "outside_24h_window"
          ? t("clients.missingDocs.reminderDialog.blocked")
          : String((err as Error).message ?? err),
      );
    } finally {
      setIsSending(false);
    }
  };

  const windowOpen = preview?.window.open ?? false;
  const canSend = Boolean(preview)
    && preview!.missing.length > 0
    && messageText.trim().length > 0
    && (windowOpen || (preview!.templateConfigured && approveTemplate));

  return (
    <Dialog open={Boolean(checklistId)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("clients.missingDocs.reminderDialog.title")}</DialogTitle>
          <DialogDescription>
            {t("clients.missingDocs.reminderDialog.description", { name: clientName, caseLabel })}
          </DialogDescription>
        </DialogHeader>

        {isLoading || !preview ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : preview.missing.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("clients.missingDocs.reminderDialog.noMissing")}
          </p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className={windowOpen
                  ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/20"
                  : "bg-amber-500/10 text-amber-700 border-amber-500/20"}
              >
                {windowOpen
                  ? t("clients.missingDocs.windowOpen")
                  : t("clients.missingDocs.windowClosed")}
              </Badge>
              <span className="text-xs text-muted-foreground">
                {windowOpen
                  ? t("clients.missingDocs.reminderDialog.windowOpenHint")
                  : t("clients.missingDocs.reminderDialog.windowClosedHint")}
              </span>
            </div>

            <div className="space-y-2">
              <Label>{t("clients.missingDocs.reminderDialog.messageLabel")}</Label>
              <Textarea
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                rows={8}
                disabled={!windowOpen}
              />
              {!windowOpen && (
                <p className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {preview.templateConfigured
                    ? t("clients.missingDocs.reminderDialog.templateConfiguredHint")
                    : t("clients.missingDocs.reminderDialog.templateMissingHint")}
                </p>
              )}
            </div>

            {!windowOpen && preview.templateConfigured && (
              <label className="flex items-start gap-2 text-sm">
                <Checkbox
                  checked={approveTemplate}
                  onCheckedChange={(checked) => setApproveTemplate(checked === true)}
                />
                <span>{t("clients.missingDocs.reminderDialog.approveTemplate")}</span>
              </label>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isSending}>
            {t("clients.missingDocs.reminderDialog.cancel")}
          </Button>
          <Button onClick={handleSend} disabled={!canSend || isSending || isLoading}>
            {isSending
              ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              : <MessageCircle className="mr-2 h-4 w-4" />}
            {t("clients.missingDocs.reminderDialog.confirmSend")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
