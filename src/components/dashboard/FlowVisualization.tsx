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
    <div className="rounded-xl border border-border bg-card p-6 shadow-soft">
      <div className="mb-4">
        <h3 className="font-semibold text-foreground">{t('dashboard.automationFlow')}</h3>
        <p className="text-sm text-muted-foreground">{t('dashboard.automationFlowSubtitle')}</p>
      </div>

      <div className="overflow-x-auto">
        <div className="flex items-center justify-between gap-2 py-4 sm:min-w-0">
          {/* WhatsApp */}
          <div className="flex flex-col items-center gap-2">
            <div
              className={cn(
                "flex h-14 w-14 items-center justify-center rounded-xl transition-all duration-300",
                whatsappConnected
                  ? "bg-success/10 shadow-glow"
                  : "bg-muted"
              )}
            >
              <FaWhatsapp
                className={cn(
                  "h-7 w-7",
                  whatsappConnected ? "text-success" : "text-muted-foreground"
                )}
              />
            </div>
            <span className="text-xs font-medium text-muted-foreground">WhatsApp</span>
          </div>

          {/* Arrow 1 */}
          <div className="flex-1 flex items-center justify-center">
            <div className={cn(
              "h-0.5 flex-1 max-w-16 transition-colors",
              whatsappConnected ? "bg-primary" : "bg-border"
            )} />
            <ArrowRight className={cn(
              "h-5 w-5 mx-1 transition-colors",
              whatsappConnected ? "text-primary" : "text-muted-foreground",
              isProcessing && "animate-pulse"
            )} />
            <div className={cn(
              "h-0.5 flex-1 max-w-16 transition-colors",
              whatsappConnected ? "bg-primary" : "bg-border"
            )} />
          </div>

          {/* Backend */}
          <div className="flex flex-col items-center gap-2">
            <div
              className={cn(
                "flex h-14 w-14 items-center justify-center rounded-xl transition-all duration-300",
                allConnected
                  ? "bg-primary/10 shadow-glow"
                  : "bg-muted"
              )}
            >
              <Server
                className={cn(
                  "h-7 w-7",
                  allConnected ? "text-primary" : "text-muted-foreground",
                  isProcessing && "animate-pulse"
                )}
              />
            </div>
            <span className="text-xs font-medium text-muted-foreground">Swiftwapdrive</span>
          </div>

          {/* Arrow 2 */}
          <div className="flex-1 flex items-center justify-center">
            <div className={cn(
              "h-0.5 flex-1 max-w-16 transition-colors",
              googleDriveConnected ? "bg-primary" : "bg-border"
            )} />
            <ArrowRight className={cn(
              "h-5 w-5 mx-1 transition-colors",
              googleDriveConnected ? "text-primary" : "text-muted-foreground",
              isProcessing && "animate-pulse"
            )} />
            <div className={cn(
              "h-0.5 flex-1 max-w-16 transition-colors",
              googleDriveConnected ? "bg-primary" : "bg-border"
            )} />
          </div>

          {/* Google Drive */}
          <div className="flex flex-col items-center gap-2">
            <div
              className={cn(
                "flex h-14 w-14 items-center justify-center rounded-xl transition-all duration-300",
                googleDriveConnected
                  ? "bg-primary/10 shadow-glow"
                  : "bg-muted"
              )}
            >
              <FaGoogleDrive
                className={cn(
                  "h-7 w-7",
                  googleDriveConnected ? "text-primary" : "text-muted-foreground"
                )}
              />
            </div>
            <span className="text-xs font-medium text-muted-foreground">{t('dashboard.googleDrive')}</span>
          </div>
        </div>
      </div>

      {/* Status */}
      <div className="mt-4 flex items-center justify-center gap-2 rounded-lg bg-muted/50 px-4 py-2">
        {allConnected ? (
          <>
            <CheckCircle2 className="h-4 w-4 text-success" />
            <span className="text-sm font-medium text-success">{t('dashboard.automationActive')}</span>
          </>
        ) : (
          <span className="text-sm text-muted-foreground">
            {/* TODO: i18n — chave dedicada para conectar serviços */}
            Conecte os serviços para ativar a automação
          </span>
        )}
      </div>
    </div>
  );
}
