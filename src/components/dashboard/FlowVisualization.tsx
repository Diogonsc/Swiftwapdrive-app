import { useTranslation } from 'react-i18next'
import { ArrowRight, CheckCircle2, FaGoogleDrive, FaWhatsapp, Server } from "@/lib/icons";
import { cn } from "@/lib/utils";

interface FlowVisualizationProps {
  whatsappConnected: boolean;
  googleDriveConnected: boolean;
  isProcessing?: boolean;
}

export function FlowVisualization({ whatsappConnected, googleDriveConnected, isProcessing }: FlowVisualizationProps) {
  const { t } = useTranslation()
  const allConnected = whatsappConnected && googleDriveConnected;

  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-4 shadow-soft sm:p-6">
      <div className="mb-4 min-w-0">
        <h3 className="font-semibold text-foreground">{t('dashboard.automationFlow')}</h3>
        <p className="text-sm text-muted-foreground">{t('dashboard.automationFlowSubtitle')}</p>
      </div>

      <div className="flex min-w-0 items-center justify-between gap-1 py-3 sm:gap-2 sm:py-4">
          {/* WhatsApp */}
          <div className="flex min-w-0 flex-col items-center gap-1.5 sm:gap-2">
            <div
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-300 sm:h-14 sm:w-14",
                whatsappConnected
                  ? "bg-success/10 shadow-glow"
                  : "bg-muted"
              )}
            >
              <FaWhatsapp
                className={cn(
                  "h-5 w-5 sm:h-7 sm:w-7",
                  whatsappConnected ? "text-success" : "text-muted-foreground"
                )}
              />
            </div>
            <span className="max-w-[4.5rem] truncate text-center text-[10px] font-medium text-muted-foreground sm:max-w-none sm:text-xs">WhatsApp</span>
          </div>

          {/* Arrow 1 */}
          <div className="flex min-w-0 flex-1 items-center justify-center">
            <div className={cn(
              "h-0.5 flex-1 max-w-16 transition-colors",
              whatsappConnected ? "bg-primary" : "bg-border"
            )} />
            <ArrowRight className={cn(
              "mx-0.5 h-4 w-4 shrink-0 transition-colors sm:mx-1 sm:h-5 sm:w-5",
              whatsappConnected ? "text-primary" : "text-muted-foreground",
              isProcessing && "animate-pulse"
            )} />
            <div className={cn(
              "h-0.5 flex-1 max-w-16 transition-colors",
              whatsappConnected ? "bg-primary" : "bg-border"
            )} />
          </div>

          {/* Backend */}
          <div className="flex min-w-0 flex-col items-center gap-1.5 sm:gap-2">
            <div
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-300 sm:h-14 sm:w-14",
                allConnected
                  ? "bg-primary/10 shadow-glow"
                  : "bg-muted"
              )}
            >
              <Server
                className={cn(
                  "h-5 w-5 sm:h-7 sm:w-7",
                  allConnected ? "text-primary" : "text-muted-foreground",
                  isProcessing && "animate-pulse"
                )}
              />
            </div>
            <span className="max-w-[4.5rem] truncate text-center text-[10px] font-medium text-muted-foreground sm:max-w-none sm:text-xs">Swiftwapdrive</span>
          </div>

          {/* Arrow 2 */}
          <div className="flex min-w-0 flex-1 items-center justify-center">
            <div className={cn(
              "h-0.5 flex-1 max-w-16 transition-colors",
              googleDriveConnected ? "bg-primary" : "bg-border"
            )} />
            <ArrowRight className={cn(
              "mx-0.5 h-4 w-4 shrink-0 transition-colors sm:mx-1 sm:h-5 sm:w-5",
              googleDriveConnected ? "text-primary" : "text-muted-foreground",
              isProcessing && "animate-pulse"
            )} />
            <div className={cn(
              "h-0.5 flex-1 max-w-16 transition-colors",
              googleDriveConnected ? "bg-primary" : "bg-border"
            )} />
          </div>

          {/* Google Drive */}
          <div className="flex min-w-0 flex-col items-center gap-1.5 sm:gap-2">
            <div
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-300 sm:h-14 sm:w-14",
                googleDriveConnected
                  ? "bg-primary/10 shadow-glow"
                  : "bg-muted"
              )}
            >
              <FaGoogleDrive
                className={cn(
                  "h-5 w-5 sm:h-7 sm:w-7",
                  googleDriveConnected ? "text-primary" : "text-muted-foreground"
                )}
              />
            </div>
            <span className="max-w-[4.5rem] truncate text-center text-[10px] font-medium text-muted-foreground sm:max-w-none sm:text-xs">{t('dashboard.googleDrive')}</span>
          </div>
      </div>

      {/* Status */}
      <div className="mt-4 flex min-w-0 items-center justify-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-center">
        {allConnected ? (
          <>
            <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
            <span className="text-sm font-medium text-success">{t('dashboard.automationActive')}</span>
          </>
        ) : (
          <span className="text-sm text-muted-foreground">
            {t('dashboard.connectServices')}
          </span>
        )}
      </div>
    </div>
  );
}
