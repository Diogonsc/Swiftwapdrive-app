import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";
import { 
  Image, 
  Video, 
  FileAudio, 
  FileText, 
  CheckCircle2, 
  XCircle, 
  Clock,
  RefreshCw,
  LucideIcon
} from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { ExtractionSummaryChip } from "@/components/files/ExtractionSummaryChip";

type MediaType = "image" | "video" | "audio" | "document";
type LogStatus = "success" | "error" | "pending" | "skipped";

interface LogEntry {
  id: string;
  mediaType: MediaType;
  fileName: string;
  sender: string;
  timestamp: Date;
  status: LogStatus;
  errorMessage?: string;
  documentCategory?: string | null;
  extractedFields?: unknown;
  showExtraction?: boolean;
}

interface ActivityLogProps {
  entries: LogEntry[];
  className?: string;
  onReprocess?: (entryId: string) => void;
  reprocessingId?: string | null;
}

const mediaIcons: Record<MediaType, LucideIcon> = {
  image: Image,
  video: Video,
  audio: FileAudio,
  document: FileText,
};

const mediaColors: Record<MediaType, string> = {
  image: "bg-blue-500/10 text-blue-500",
  video: "bg-purple-500/10 text-purple-500",
  audio: "bg-orange-500/10 text-orange-500",
  document: "bg-emerald-500/10 text-emerald-500",
};

function truncateFileNameForMobile(fileName: string, maxLength = 22): string {
  if (fileName.length <= maxLength) return fileName;
  return `${fileName.slice(0, maxLength)}...`;
}

export function ActivityLog({ entries, className, onReprocess, reprocessingId }: ActivityLogProps) {
  const { t, i18n } = useTranslation();

  const statusConfig: Record<LogStatus, { icon: LucideIcon; color: string; labelKey: string }> = {
    success: { icon: CheckCircle2, color: "text-success", labelKey: "dashboard.saved" },
    error: { icon: XCircle, color: "text-destructive", labelKey: "logs.statusError" },
    pending: { icon: Clock, color: "text-warning", labelKey: "logs.statusPending" },
    skipped: { icon: XCircle, color: "text-muted-foreground", labelKey: "logs.statusSkipped" },
  };

  const formatRelativeTime = (date: Date): string => {
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return t("dashboard.activity.now");
    if (minutes < 60) return t("dashboard.activity.minutesAgo", { count: minutes });
    if (hours < 24) return `${hours}${t("dashboard.hoursAgo")}`;
    return `${days}${t("dashboard.daysAgo")}`;
  };

  if (entries.length === 0) {
    return (
      <div className={cn("flex flex-col items-center justify-center py-12 text-center", className)}>
        <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mb-4">
          <Clock className="h-6 w-6 text-muted-foreground" />
        </div>
        <p className="text-sm font-medium text-muted-foreground">{t("notifications.empty")}</p>
        <p className="text-xs text-muted-foreground mt-1">
          {t("dashboard.recentActivity")}
        </p>
      </div>
    );
  }

  return (
    <div className={cn("space-y-1", className)}>
      {entries.map((entry, index) => {
        const MediaIcon = mediaIcons[entry.mediaType];
        const StatusIcon = statusConfig[entry.status].icon;

        return (
          <div
            key={entry.id}
            className={cn(
              "group rounded-lg px-2 py-2.5 transition-colors hover:bg-muted/50 sm:px-3",
              index === 0 && "animate-fade-in"
            )}
          >
            <div className="flex min-w-0 items-start gap-3">
              <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", mediaColors[entry.mediaType])}>
                <MediaIcon className="h-4 w-4" />
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">
                  <span className="sm:hidden">
                    {truncateFileNameForMobile(entry.fileName)}
                  </span>
                  <span className="hidden sm:inline">{entry.fileName}</span>
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {t("logs.sender")} <span className="font-medium">{entry.sender}</span>
                </p>
                {entry.showExtraction && entry.documentCategory && (
                  <div className="mt-1 min-w-0">
                    <ExtractionSummaryChip
                      category={entry.documentCategory}
                      extractedFields={entry.extractedFields}
                      locale={i18n.language}
                      className="max-w-full text-xs"
                    />
                  </div>
                )}
                <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <StatusIcon className={cn("h-4 w-4 shrink-0", statusConfig[entry.status].color)} />
                    <span className={cn("truncate text-xs font-medium", statusConfig[entry.status].color)}>
                      {t(statusConfig[entry.status].labelKey)}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {(entry.status === "pending" || entry.status === "error") && onReprocess && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => onReprocess(entry.id)}
                        disabled={reprocessingId === entry.id}
                      >
                        {reprocessingId === entry.id ? (
                          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <>
                            <RefreshCw className="h-3.5 w-3.5 mr-1" />
                            {t("dashboard.activity.reprocess")}
                          </>
                        )}
                      </Button>
                    )}
                    <span className="w-14 text-right text-xs text-muted-foreground">
                      {formatRelativeTime(entry.timestamp)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export type { LogEntry, MediaType, LogStatus };
