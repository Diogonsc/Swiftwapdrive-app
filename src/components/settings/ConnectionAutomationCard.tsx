import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, Shield } from "@/lib/icons";
import { format } from "date-fns";
import { getDateFnsLocale } from "@/i18n/dateLocale";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

export type ConnectionAutomationStatus = "connected" | "disconnected" | "pending" | "error";

export interface ConnectionAutomationConnection {
  id: string;
  label: string | null;
  phone_number_id: string | null;
  meta_phone_number_id: string | null;
  customer_phone_number: string | null;
  status: ConnectionAutomationStatus;
  connected_at: string | null;
  automation_paused: boolean;
  automation_paused_at: string | null;
  automation_pause_reason: string | null;
}

export interface ConnectionAutomationCardProps {
  connection: ConnectionAutomationConnection;
  onUpdate: () => void;
}

function connectionTitle(
  connection: ConnectionAutomationConnection,
  t: (key: string, options?: Record<string, string>) => string,
): string {
  if (connection.label?.trim()) {
    return connection.label.trim();
  }
  const id = connection.phone_number_id ?? "";
  const suffix = id.length >= 4 ? id.slice(-4) : id || "????";
  return t("settings.automation.fallbackTitle", { suffix });
}

function metaPhoneNumberId(connection: ConnectionAutomationConnection): string {
  return connection.meta_phone_number_id || connection.phone_number_id || "—";
}

function statusBadge(status: ConnectionAutomationStatus, t: (key: string) => string) {
  if (status === "connected") {
    return <Badge className="bg-primary/10 text-primary border-primary/20">{t("admin.status.connected")}</Badge>;
  }
  if (status === "pending") {
    return <Badge variant="secondary">{t("admin.status.pending")}</Badge>;
  }
  if (status === "error") {
    return <Badge variant="destructive">{t("admin.status.error")}</Badge>;
  }
  return <Badge variant="outline">{t("admin.status.disconnected")}</Badge>;
}

function formatPausedAt(iso: string, dateTimeFormat: string): string {
  return format(new Date(iso), dateTimeFormat, { locale: getDateFnsLocale() });
}

export function ConnectionAutomationCard({ connection, onUpdate }: ConnectionAutomationCardProps) {
  const { t } = useTranslation();
  const [isSaving, setIsSaving] = useState(false);
  const [paused, setPaused] = useState(connection.automation_paused);

  useEffect(() => {
    setPaused(connection.automation_paused);
  }, [connection.automation_paused, connection.id]);

  const handleToggle = async (checked: boolean) => {
    const previous = paused;
    setPaused(checked);
    setIsSaving(true);

    const willPause = checked;

    try {
      const { error } = await supabase
        .from("whatsapp_connections")
        .update({
          automation_paused: willPause,
          automation_paused_at: willPause ? new Date().toISOString() : null,
          automation_pause_reason: null,
        })
        .eq("id", connection.id);

      if (error) throw error;

      toast.success(willPause ? t("settings.automation.pauseSuccess") : t("settings.automation.resumeSuccess"));
      onUpdate();
    } catch (err) {
      console.error(err);
      setPaused(previous);
      toast.error(willPause ? t("settings.automation.pauseError") : t("settings.automation.resumeError"));
    } finally {
      setIsSaving(false);
    }
  };

  const dateTimeFormat = t("settings.automation.dateTimeFormat");
  const pausedAtLabel =
    connection.automation_paused_at && paused
      ? formatPausedAt(connection.automation_paused_at, dateTimeFormat)
      : null;
  const pauseReason = connection.automation_pause_reason?.trim();

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="font-medium text-foreground">{connectionTitle(connection, t)}</p>
            <p className="font-mono text-xs text-muted-foreground">
              {t("settings.whatsapp.phoneNumberId")}: {metaPhoneNumberId(connection)}
            </p>
            {connection.customer_phone_number ? (
              <p className="text-xs text-muted-foreground">
                {t("settings.automation.yourNumber")} {connection.customer_phone_number}
              </p>
            ) : null}
          </div>
          {statusBadge(connection.status, t)}
        </div>

        <Separator />

        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <Switch
              id={`automation-pause-${connection.id}`}
              checked={paused}
              onCheckedChange={handleToggle}
              disabled={isSaving}
            />
            <Label
              htmlFor={`automation-pause-${connection.id}`}
              className="cursor-pointer text-sm font-medium leading-none"
            >
              {paused ? t("settings.automation.automationPaused") : t("settings.automation.pauseAutomation")}
            </Label>
            {isSaving ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" /> : null}
          </div>

          <p className="text-xs text-muted-foreground">
            {t("settings.automation.pauseWarning")}
          </p>

          {paused ? (
            <div className="space-y-2 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className="gap-1 bg-amber-500/10 text-amber-600 border-amber-500/30 dark:text-amber-400"
                >
                  <Shield className="h-3 w-3" />
                  {t("settings.automation.automationPaused")}
                </Badge>
              </div>
              {pausedAtLabel ? (
                <p className="text-xs text-muted-foreground">{t("settings.automation.pausedAt")} {pausedAtLabel}</p>
              ) : null}
              {pauseReason ? (
                <p className="text-xs text-muted-foreground">{pauseReason}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
