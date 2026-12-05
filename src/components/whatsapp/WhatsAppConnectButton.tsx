import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { CheckCircle2 } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { WhatsAppEmbeddedSignup } from '@/components/whatsapp/WhatsAppEmbeddedSignup'

interface WhatsAppConnectButtonProps {
  onSuccess?: (data: { phone_number?: string; status: string }) => void
  onError?: (error: string) => void
  className?: string
  variant?: 'default' | 'compact'
  currentStatus?: 'connected' | 'disconnected' | 'pending' | 'error'
  connectedNumber?: string
}

export function WhatsAppConnectButton({
  onSuccess,
  onError,
  className,
  variant = 'default',
  currentStatus = 'disconnected',
  connectedNumber,
}: WhatsAppConnectButtonProps) {
  const { t } = useTranslation()
  const compactBox = variant === 'compact'

  if (currentStatus === 'pending') return <div className="rounded-lg border bg-muted/30 p-4 text-sm">A conexão está em configuração. Mantenha o WhatsApp Business aberto. Se ela não for concluída, entre em contato com o suporte.</div>

  if (currentStatus === 'connected') {
    return (
      <div className={cn('rounded-lg bg-primary/5 p-4 space-y-2', compactBox && 'p-3 text-sm', className)}>
        <div className="flex items-center gap-2 text-primary">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span className="font-medium text-sm">{t('whatsapp.connected')}</span>
          <Badge variant="default" className="ml-auto">{t('dashboard.active')}</Badge>
        </div>
        {connectedNumber && (
          <p className="text-xs text-muted-foreground pl-7">
            {t('dashboard.number')}: <span className="font-mono font-medium">{connectedNumber}</span>
          </p>
        )}
        <p className="text-xs text-muted-foreground pl-7">
          {t('settings.whatsapp.connectedSubtitle')}
        </p>
      </div>
    )
  }

  return (
    <div className={cn('space-y-4', compactBox && 'space-y-3', className)}>
      <WhatsAppEmbeddedSignup
        onSuccess={onSuccess}
        onError={onError}
      />
    </div>
  )
}
