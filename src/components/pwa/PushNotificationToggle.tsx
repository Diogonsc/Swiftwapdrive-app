import { useTranslation } from "react-i18next";
import { usePushNotification } from "@/hooks/usePushNotification";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export function PushNotificationToggle() {
  const { t } = useTranslation();
  const { isSupported, permission, isSubscribed, isLoading, subscribe, unsubscribe } =
    usePushNotification();

  if (!isSupported) {
    return (
      <div className="flex items-center justify-between opacity-50">
        <div>
          <Label>{t("settings.general.pushNotifications")}</Label>
          <p className="text-xs text-muted-foreground mt-0.5">{t("settings.general.pushSubtitle")}</p>
        </div>
        <Badge variant="secondary">{t("admin.blockedAccess.default")}</Badge>
      </div>
    );
  }

  if (permission === "denied") {
    return (
      <div className="flex items-center justify-between">
        <div>
          <Label>{t("settings.general.pushNotifications")}</Label>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t("oauth.denied")}
          </p>
        </div>
        <Badge variant="destructive">{t("settings.blockLayers.blocked")}</Badge>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between">
      <div>
        <Label>{t("settings.general.pushNotifications")}</Label>
        <p className="text-xs text-muted-foreground mt-0.5">
          {t("settings.general.pushSubtitle")}
        </p>
      </div>
      <Switch
        checked={isSubscribed}
        disabled={isLoading}
        onCheckedChange={(checked) => (checked ? void subscribe() : void unsubscribe())}
      />
    </div>
  );
}
