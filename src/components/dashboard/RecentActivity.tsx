import { useTranslation } from 'react-i18next'
import { ActivityLog, LogEntry } from "@/components/ui/ActivityLog";
import { Button } from "@/components/ui/button";
import { ArrowRight, RefreshCw } from "@/lib/icons";

interface RecentActivityProps {
  entries: LogEntry[];
  onRefresh: () => void;
  onViewAll: () => void;
  onReprocess?: (entryId: string) => void;
  reprocessingId?: string | null;
  isLoading?: boolean;
}

export function RecentActivity({ entries, onRefresh, onViewAll, onReprocess, reprocessingId, isLoading }: RecentActivityProps) {
  const { t } = useTranslation()

  return (
    <div className="rounded-xl border border-border bg-card shadow-soft">
      {/* Header */}
      <div className="flex min-w-0 flex-col gap-3 border-b border-border px-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="min-w-0">
          <h2 className="font-semibold text-foreground">{t('dashboard.recentActivity')}</h2>
          <p className="text-sm text-muted-foreground">{t('dashboard.lastProcessed')}</p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="min-w-0 flex-1 sm:flex-none"
            onClick={onRefresh}
            disabled={isLoading}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${isLoading ? "animate-spin" : ""}`} />
            {t('dashboard.update')}
          </Button>
          <Button variant="outline" size="sm" className="min-w-0 flex-1 sm:flex-none" onClick={onViewAll}>
            {t('dashboard.viewAll')}
            <ArrowRight className="h-4 w-4 ml-2" />
          </Button>
        </div>
      </div>

      {/* Content */}
      <div className="p-2">
        <ActivityLog
          entries={entries.slice(0, 8)}
          onReprocess={onReprocess}
          reprocessingId={reprocessingId}
        />
      </div>
    </div>
  );
}
