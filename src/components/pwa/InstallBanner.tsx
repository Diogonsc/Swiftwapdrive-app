import { useState } from "react";
import { useTranslation } from "react-i18next";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Cloud, DevicePhoneMobile, HiXMark } from "@/lib/icons";
import logo from "@/assets/logo.png"

export function InstallBanner() {
  const { t } = useTranslation();
  const { canPrompt, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [dismissed, setDismissed] = useState(false);

  if (isInstalled || dismissed) return null;

  if (isIOS) {
    return (
      <Card className="border-primary/30 bg-primary/5">
        <CardContent className="flex items-start gap-3 p-4">
          <div className="flex items-center justify-center rounded-lg">
            <img src={logo} alt={t("common.appName")} className="h-10 w-10 rounded-lg text-primary-foreground" />
            <Cloud className="h-5 w-5 text-primary-foreground" />
          </div>
          <div className="flex-1 space-y-1">
            <p className="text-sm font-semibold text-foreground">{t("pwa.install.iosTitle")}</p>
            <p className="text-xs text-muted-foreground">
              {t("pwa.install.iosDescription")}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0 -mt-1 -mr-1"
            onClick={() => setDismissed(true)}
          >
            <HiXMark className="h-4 w-4" />
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!canPrompt) return null;

  return (
    <Card className="border-primary/30 bg-primary/5">
      <CardContent className="flex items-center gap-3 p-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary">
          <DevicePhoneMobile className="h-5 w-5 text-primary-foreground" />
        </div>
        <div className="flex-1 space-y-0.5">
          <p className="text-sm font-semibold text-foreground">{t("pwa.install.title")}</p>
          <p className="text-xs text-muted-foreground">
            {t("pwa.install.description")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => setDismissed(true)}>
            {t("pwa.install.later")}
          </Button>
          <Button size="sm" onClick={promptInstall}>
            {t("pwa.install.install")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
