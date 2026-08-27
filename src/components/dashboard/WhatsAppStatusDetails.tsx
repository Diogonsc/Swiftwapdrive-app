import { useTranslation } from 'react-i18next'
import { CheckCircle2, Clock, AlertCircle, RefreshCw } from "@/lib/icons";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { WhatsAppConnectButton } from "@/components/whatsapp/WhatsAppConnectButton";

interface WhatsAppStatusDetailsProps {
  status: "connected" | "disconnected" | "pending" | "error";
  /** Número de exibição (Meta: E.164 do perfil ou rótulo). */
  businessNumber?: string;
  connectedAt?: string;
  lastMessageAt?: string;
  onRefresh?: () => void;
  onWhatsAppConnected?: (data: any) => void;
  isRefreshing?: boolean;
}

export function WhatsAppStatusDetails({
  status,
  businessNumber,
  connectedAt,
  lastMessageAt,
  onRefresh,
  onWhatsAppConnected,
  isRefreshing,
}: WhatsAppStatusDetailsProps) {
  const { t, i18n } = useTranslation()

  const getStatusConfig = () => {
    switch (status) {
      case "connected":
        return {
          icon: CheckCircle2,
          color: "text-emerald-500",
          bgColor: "bg-emerald-500/10",
          label: t('dashboard.connected'),
          badgeVariant: "default" as const,
        };
      case "pending":
        return {
          icon: Clock,
          color: "text-amber-500",
          bgColor: "bg-amber-500/10",
          label: "Configurando...", // TODO: i18n
          badgeVariant: "secondary" as const,
        };
      case "error":
        return {
          icon: AlertCircle,
          color: "text-destructive",
          bgColor: "bg-destructive/10",
          label: t('connections.error'),
          badgeVariant: "destructive" as const,
        };
      default:
        return {
          icon: AlertCircle,
          color: "text-muted-foreground",
          bgColor: "bg-muted",
          label: t('dashboard.disconnected'),
          badgeVariant: "outline" as const,
        };
    }
  };

  const config = getStatusConfig();
  const StatusIcon = config.icon;

  const formatDate = (dateString?: string) => {
    if (!dateString) return "—";
    return new Date(dateString).toLocaleString(i18n.language === 'en' ? 'en-US' : 'pt-BR', {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <Card className="border-border/50">
      <CardHeader className="pb-3">
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex min-w-0 items-center gap-2 text-base font-medium">
            <div className={`shrink-0 rounded-full p-1.5 ${config.bgColor}`}>
              <StatusIcon className={`h-4 w-4 ${config.color}`} />
            </div>
            <span className="truncate">{t('dashboard.whatsappStatus')}</span>
          </CardTitle>
          <div className="flex shrink-0 items-center gap-2 self-start sm:self-auto">
            <Badge variant={config.badgeVariant}>{config.label}</Badge>
            {onRefresh && status !== 'disconnected' && (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={onRefresh}
                disabled={isRefreshing}
              >
                <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Connection details */}
        {status === 'connected' && businessNumber && (
          <div className="grid gap-2 text-sm">
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground shrink-0">{t('dashboard.number')}:</span>
              <code className="text-xs bg-muted px-2 py-0.5 rounded text-right break-all">
                {businessNumber}
              </code>
            </div>
          </div>
        )}

        {/* Timestamps */}
        {status !== 'disconnected' && (
          <div className="grid gap-2 text-sm">
            <div className="flex min-w-0 justify-between gap-2">
              <span className="shrink-0 text-muted-foreground">{t('dashboard.connectedAt')}:</span>
              <span className="min-w-0 text-right break-words">{formatDate(connectedAt)}</span>
            </div>
            <div className="flex min-w-0 justify-between gap-2">
              <span className="shrink-0 text-muted-foreground">{t('dashboard.lastMessage')}:</span>
              <span className="min-w-0 text-right break-words">{formatDate(lastMessageAt)}</span>
            </div>
          </div>
        )}

        {/* Disconnected: show connect button */}
        {status === 'disconnected' && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {/* TODO: i18n — texto longo de conexão Meta */}
              Conecte seu WhatsApp Business com a API oficial da Meta (token permanente + Phone Number ID).
              Suas mídias continuam sendo recebidas no mesmo número dos seus clientes.
            </p>
            <WhatsAppConnectButton
              onSuccess={onWhatsAppConnected}
              currentStatus="disconnected"
            />
          </div>
        )}

        {/* Error: show reconnect */}
        {status === 'error' && (
          <div className="space-y-3">
            <p className="text-sm text-destructive">
              {/* TODO: i18n */}
              Houve um problema com a conexão. Tente reconectar.
            </p>
            <WhatsAppConnectButton
              onSuccess={onWhatsAppConnected}
              currentStatus="error"
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
