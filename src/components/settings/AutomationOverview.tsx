import { DevicePhoneMobile, ShieldX, Zap } from "@/lib/icons";
import { cn } from "@/lib/utils";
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
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <div className="flex items-center gap-3 rounded-lg border bg-card p-4">
        <MetricIcon>
          <Zap className="h-4 w-4 text-muted-foreground" />
        </MetricIcon>
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-medium text-foreground">Automação global</p>
          <p
            className={cn(
              "text-sm font-semibold",
              autoSyncEnabled ? "text-emerald-600 dark:text-emerald-500" : "text-destructive",
            )}
          >
            {autoSyncEnabled ? "Ativa" : "Pausada"}
          </p>
          <p className="text-xs text-muted-foreground">(controlar na aba Geral)</p>
        </div>
      </div>

      <div className="flex items-center gap-3 rounded-lg border bg-card p-4">
        <MetricIcon>
          <DevicePhoneMobile className="h-4 w-4 text-muted-foreground" />
        </MetricIcon>
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-medium text-foreground">Conexões pausadas</p>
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
          <p className="text-sm font-medium text-foreground">Contatos bloqueados</p>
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
