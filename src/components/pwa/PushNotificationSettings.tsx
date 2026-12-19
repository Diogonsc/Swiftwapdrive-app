import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import { usePushNotification } from "@/hooks/usePushNotification";
import { supabase } from "@/integrations/supabase/client";

interface PushConfig {
  enabled: boolean;
  newDocuments: boolean;
  reviewQueue: boolean;
  checklistCompleted: boolean;
  missingDocsDaily: boolean;
  billing: boolean;
}

const DEFAULT_CONFIG: PushConfig = {
  enabled: false,
  newDocuments: true,
  reviewQueue: true,
  checklistCompleted: true,
  missingDocsDaily: true,
  billing: true,
};

/**
 * Etapa 4 — avisos push no PWA: flag por usuário, preferência por
 * tipo de aviso, inscrição deste aparelho e botão de teste.
 * No iPhone, orienta instalar na tela inicial (push exige o app
 * instalado, iOS 16.4+).
 */
export function PushNotificationSettings() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const {
    isSupported,
    isIOS,
    isStandalone,
    permission,
    isSubscribed,
    isLoading,
    error,
    subscribe,
    unsubscribe,
    sendTest,
  } = usePushNotification();
  const [config, setConfig] = useState<PushConfig>(DEFAULT_CONFIG);
  const [isTesting, setIsTesting] = useState(false);

  useEffect(() => {
    if (!user) return;
    void supabase
      .from("user_settings")
      .select(
        "push_notifications_enabled, push_pref_new_documents, push_pref_review_queue, push_pref_checklist_completed, push_pref_missing_docs_daily, push_pref_billing",
      )
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        const row = data as Record<string, boolean | null>;
        setConfig({
          enabled: row.push_notifications_enabled ?? false,
          newDocuments: row.push_pref_new_documents ?? true,
          reviewQueue: row.push_pref_review_queue ?? true,
          checklistCompleted: row.push_pref_checklist_completed ?? true,
          missingDocsDaily: row.push_pref_missing_docs_daily ?? true,
          billing: row.push_pref_billing ?? true,
        });
      });
  }, [user]);

  const updateConfig = useCallback(
    async (patch: Partial<PushConfig>, column: string, value: boolean) => {
      if (!user) return;
      setConfig((prev) => ({ ...prev, ...patch }));
      const { error: updateError } = await supabase
        .from("user_settings")
        .update({ [column]: value })
        .eq("user_id", user.id);
      if (updateError) {
        toast.error(t("settings.toast.saveError"));
        setConfig((prev) => ({ ...prev, ...Object.fromEntries(Object.keys(patch).map((k) => [k, !value])) }));
      }
    },
    [user, t],
  );

  const handleTest = async () => {
    setIsTesting(true);
    try {
      const result = await sendTest();
      if (result.sent > 0) {
        toast.success(t("settings.general.push.testSent"));
      } else if (result.reason === "no_subscription") {
        toast.error(t("settings.general.push.testNoDevice"));
      } else {
        toast.error(t("settings.general.push.testFailed"));
      }
    } finally {
      setIsTesting(false);
    }
  };

  const prefRows: Array<{
    key: keyof PushConfig;
    column: string;
    labelKey: string;
    hintKey: string;
  }> = [
    {
      key: "newDocuments",
      column: "push_pref_new_documents",
      labelKey: "settings.general.push.prefNewDocuments",
      hintKey: "settings.general.push.prefNewDocumentsHint",
    },
    {
      key: "reviewQueue",
      column: "push_pref_review_queue",
      labelKey: "settings.general.push.prefReviewQueue",
      hintKey: "settings.general.push.prefReviewQueueHint",
    },
    {
      key: "checklistCompleted",
      column: "push_pref_checklist_completed",
      labelKey: "settings.general.push.prefChecklistCompleted",
      hintKey: "settings.general.push.prefChecklistCompletedHint",
    },
    {
      key: "missingDocsDaily",
      column: "push_pref_missing_docs_daily, push_pref_billing",
      labelKey: "settings.general.push.prefMissingDocsDaily",
      hintKey: "settings.general.push.prefMissingDocsDailyHint",
    },
    {
      key: "billing",
      column: "push_pref_billing",
      labelKey: "settings.general.push.prefBilling",
      hintKey: "settings.general.push.prefBillingHint",
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-0.5">
          <Label>{t("settings.general.push.enable")}</Label>
          <p className="text-xs text-muted-foreground max-w-prose">
            {t("settings.general.push.enableHint")}
          </p>
        </div>
        <Switch
          checked={config.enabled}
          onCheckedChange={(checked) =>
            void updateConfig({ enabled: checked }, "push_notifications_enabled", checked)
          }
        />
      </div>

      {config.enabled && (
        <>
          {isIOS && !isStandalone && (
            <div className="rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 text-sm space-y-1">
              <p className="font-medium">{t("settings.general.push.iosInstallTitle")}</p>
              <p className="text-muted-foreground">{t("settings.general.push.iosInstallHint")}</p>
            </div>
          )}

          {!isSupported && !(isIOS && !isStandalone) && (
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground">
                {t("settings.general.push.unsupported")}
              </p>
              <Badge variant="secondary">{t("admin.blockedAccess.default")}</Badge>
            </div>
          )}

          {isSupported && permission === "denied" && (
            <p className="text-xs text-destructive">{t("settings.general.push.deniedHint")}</p>
          )}

          {isSupported && permission !== "denied" && (
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <Label>{t("settings.general.push.thisDevice")}</Label>
                <p className="text-xs text-muted-foreground max-w-prose">
                  {t("settings.general.push.thisDeviceHint")}
                </p>
                {error === "not_configured" && (
                  <p className="text-xs text-destructive">
                    {t("settings.general.push.notConfigured")}
                  </p>
                )}
                {error === "failed" && (
                  <p className="text-xs text-destructive">{t("settings.general.push.failed")}</p>
                )}
              </div>
              <Switch
                checked={isSubscribed}
                disabled={isLoading}
                onCheckedChange={(checked) =>
                  void (checked ? subscribe() : unsubscribe())
                }
              />
            </div>
          )}

          <div className="space-y-3 border-t pt-3">
            {prefRows.map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <Label>{t(row.labelKey)}</Label>
                  <p className="text-xs text-muted-foreground max-w-prose">{t(row.hintKey)}</p>
                </div>
                <Switch
                  checked={Boolean(config[row.key])}
                  onCheckedChange={(checked) =>
                    void updateConfig({ [row.key]: checked }, row.column, checked)
                  }
                />
              </div>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleTest()}
            disabled={isTesting || !isSubscribed}
          >
            {t("settings.general.push.testButton")}
          </Button>
        </>
      )}
    </div>
  );
}
