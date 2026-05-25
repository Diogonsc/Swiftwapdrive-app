import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { WhatsAppConnection } from "@/hooks/useConnections";
import { supabase } from "@/integrations/supabase/client";
import { Calendar as CalendarIcon, Loader2 } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { getDateFnsLocale } from "@/i18n/dateLocale";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

const SCOPE_ALL = "__all__";

function normalizeWaId(raw: string): string {
  return raw.replace(/\D/g, "");
}

function connectionLabel(connection: WhatsAppConnection): string {
  return (
    connection.label?.trim() ||
    connection.customer_phone_number ||
    connection.phone_number_id ||
    "WhatsApp"
  );
}

function isDuplicateBlockError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "23505") return true;
  const msg = (error.message || "").toLowerCase();
  return msg.includes("unique") || msg.includes("duplicate") || msg.includes("uq_contact_blocks");
}

export interface ContactBlockDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  whatsappConnections: WhatsAppConnection[];
  onSuccess?: () => void;
}

export function ContactBlockDialog({
  open,
  onOpenChange,
  userId,
  whatsappConnections,
  onSuccess,
}: ContactBlockDialogProps) {
  const { t } = useTranslation();
  const [phoneInput, setPhoneInput] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [scope, setScope] = useState(SCOPE_ALL);
  const [reason, setReason] = useState("");
  const [blockedUntil, setBlockedUntil] = useState<Date | undefined>();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const resetForm = useCallback(() => {
    setPhoneInput("");
    setDisplayName("");
    setScope(SCOPE_ALL);
    setReason("");
    setBlockedUntil(undefined);
    setFormError(null);
  }, []);

  useEffect(() => {
    if (!open) {
      resetForm();
    }
  }, [open, resetForm]);

  const handlePhoneChange = (value: string) => {
    setPhoneInput(normalizeWaId(value).slice(0, 15));
    setFormError(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const normalizedPhone = normalizeWaId(phoneInput);
    if (normalizedPhone.length < 8) {
      setFormError(t("settings.automation.phoneInvalid"));
      return;
    }
    if (normalizedPhone.length > 15) {
      setFormError(t("settings.automation.phoneInvalid"));
      return;
    }

    const whatsappConnectionId = scope === SCOPE_ALL ? null : scope;

    let blockedUntilIso: string | null = null;
    if (blockedUntil) {
      const endOfDay = new Date(blockedUntil);
      endOfDay.setHours(23, 59, 59, 999);
      blockedUntilIso = endOfDay.toISOString();
    }

    setIsSubmitting(true);
    try {
      const { error } = await supabase.from("contact_sync_blocks").insert({
        user_id: userId,
        whatsapp_connection_id: whatsappConnectionId,
        sender_phone_normalized: normalizedPhone,
        sender_display_name: displayName.trim() || null,
        rule: "block",
        reason: reason.trim() || null,
        blocked_until: blockedUntilIso,
        source: "manual",
        created_by: userId,
      });

      if (error) {
        if (isDuplicateBlockError(error)) {
          setFormError(t("settings.automation.duplicateError"));
          return;
        }
        throw error;
      }

      toast.success(t("settings.automation.blockSuccess"));
      onOpenChange(false);
      onSuccess?.();
    } catch (err) {
      console.error(err);
      toast.error(t("settings.automation.blockError"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("settings.automation.blockContact")}</DialogTitle>
          <DialogDescription>
            {t("settings.automation.pauseWarning")}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="block-phone">{t("settings.automation.phone")}</Label>
            <Input
              id="block-phone"
              inputMode="numeric"
              autoComplete="tel"
              placeholder="5511987654321"
              value={phoneInput}
              onChange={(e) => handlePhoneChange(e.target.value)}
              disabled={isSubmitting}
              required
            />
            <p className="text-xs text-muted-foreground">
              Somente dígitos, como enviado pelo WhatsApp (8 a 15 caracteres).
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="block-display-name">{t("settings.automation.displayName")}</Label>
            <Input
              id="block-display-name"
              placeholder="Cliente, fornecedor..."
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              disabled={isSubmitting}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="block-scope">{t("settings.automation.scope")}</Label>
            <Select value={scope} onValueChange={setScope} disabled={isSubmitting}>
              <SelectTrigger id="block-scope">
                <SelectValue placeholder={t("settings.automation.scope")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SCOPE_ALL}>{t("settings.automation.allConnections")}</SelectItem>
                {whatsappConnections.map((connection) => (
                  <SelectItem key={connection.id} value={connection.id}>
                    {connectionLabel(connection)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="block-reason">{t("settings.automation.reason")}</Label>
            <Textarea
              id="block-reason"
              placeholder="Ex.: solicitou parar o envio de arquivos"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={isSubmitting}
              rows={2}
            />
          </div>

          <div className="space-y-2">
            <Label>{t("settings.automation.blockUntil")}</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className={cn(
                    "w-full justify-start text-left font-normal",
                    !blockedUntil && "text-muted-foreground",
                  )}
                  disabled={isSubmitting}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {blockedUntil
                    ? format(blockedUntil, "dd/MM/yyyy", { locale: getDateFnsLocale() })
                    : t("settings.automation.permanent")}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={blockedUntil}
                  onSelect={setBlockedUntil}
                  locale={getDateFnsLocale()}
                  disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0))}
                />
              </PopoverContent>
            </Popover>
            {blockedUntil && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-auto px-0 text-xs text-muted-foreground"
                onClick={() => setBlockedUntil(undefined)}
                disabled={isSubmitting}
              >
                {t("settings.automation.clearDateHint")}
              </Button>
            )}
          </div>

          {formError && (
            <p className="text-sm text-destructive" role="alert">
              {formError}
            </p>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              {t("settings.automation.cancel")}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {t("settings.automation.saving")}
                </>
              ) : (
                t("settings.automation.blockContact")
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
