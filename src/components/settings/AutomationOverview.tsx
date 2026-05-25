import { DevicePhoneMobile, ShieldX, Zap } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";
import type { ReactNode } from "react";

export interface AutomationOverviewProps {
  autoSyncEnabled: boolean;
  pausedConnectionsCount: number;
  blockedContactsCount: number;
}

function MetricIcon({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted">
      {children}
    </div>
  );
}

export function AutomationOverview({
  autoSyncEnabled,
  pausedConnectionsCount,
  blockedContactsCount,
}: AutomationOverviewProps) {
  const { t } = useTranslation();

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <div className="flex items-center gap-3 rounded-lg border bg-card p-4">
        <MetricIcon>
          <Zap className="h-4 w-4 text-muted-foreground" />
        </MetricIcon>
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-medium text-foreground">{t("settings.automation.globalAutomation")}</p>
          <p
            className={cn(
              "text-sm font-semibold",
              autoSyncEnabled ? "text-emerald-600 dark:text-emerald-500" : "text-destructive",
            )}
          >
            {autoSyncEnabled ? t("settings.automation.activeLabel") : t("settings.automation.paused")}
          </p>
          <p className="text-xs text-muted-foreground">{t("settings.automation.controlInGeneral")}</p>
        </div>
      </div>

      <div className="flex items-center gap-3 rounded-lg border bg-card p-4">
        <MetricIcon>
          <DevicePhoneMobile className="h-4 w-4 text-muted-foreground" />
        </MetricIcon>
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-medium text-foreground">{t("settings.automation.pausedConnections")}</p>
          <p
            className={cn(
              "text-sm font-semibold tabular-nums",
              pausedConnectionsCount > 0
                ? "text-amber-600 dark:text-amber-500"
                : "text-muted-foreground",
            )}
          >
            {pausedConnectionsCount}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3 rounded-lg border bg-card p-4">
        <MetricIcon>
          <ShieldX className="h-4 w-4 text-muted-foreground" />
        </MetricIcon>
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-medium text-foreground">{t("settings.automation.blockedContacts")}</p>
          <p
            className={cn(
              "text-sm font-semibold tabular-nums",
              blockedContactsCount > 0
                ? "text-slate-600 dark:text-slate-400"
                : "text-muted-foreground",
            )}
          >
            {blockedContactsCount}
          </p>
        </div>
      </div>
    </div>
  );
}
