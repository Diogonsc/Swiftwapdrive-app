import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { CheckCircle2, FaWhatsapp, Loader2, XCircle } from '@/lib/icons'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { cn } from '@/lib/utils'
import { WhatsAppEmbeddedSignup } from '@/components/whatsapp/WhatsAppEmbeddedSignup'

type ConnectStep = 'idle' | 'connecting' | 'success' | 'error'

interface WhatsAppConnectButtonProps {
  onSuccess?: (data: { phone_number?: string; status: string }) => void
  onError?: (error: string) => void
  className?: string
  variant?: 'default' | 'compact'
  currentStatus?: 'connected' | 'disconnected' | 'pending' | 'error'
  connectedNumber?: string
}

function formatPhoneNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.startsWith('55') && digits.length >= 12) return `+${digits}`
  if (!digits.startsWith('55') && digits.length >= 10) return `+55${digits}`
  return `+${digits}`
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
  const [step, setStep] = useState<ConnectStep>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [phoneNumber, setPhoneNumber] = useState('')
  const [showManual, setShowManual] = useState(false)
  const compactBox = variant === 'compact'

  const handleConnect = async () => {
    setErrorMessage(null)

    const rawPhone = phoneNumber.trim()
    if (!rawPhone) {
      setErrorMessage(t('settings.automation.phoneInvalid'))
      return
    }

    const formattedPhone = formatPhoneNumber(rawPhone)

    if (formattedPhone.replace(/\D/g, '').length < 12) {
      setErrorMessage(t('settings.automation.phoneInvalid'))
      return
    }

    try {
      setStep('connecting')

      const { data: { session } } = await supabase.auth.getSession()
      if (!session) throw new Error(t('oauth.notLoggedIn'))

      const { data, error } = await supabase.functions.invoke('meta-embedded-signup', {
        body: { phoneNumber: formattedPhone },
      })

      if (error) throw new Error(error.message || t('whatsapp.error'))
      if (!data?.success) throw new Error(data?.error || t('whatsapp.error'))

      setStep('success')
      toast.success(t('whatsapp.connected'))
      onSuccess?.({
        phone_number: data.display_phone_number || formattedPhone,
        status: 'connected',
      })
    } catch (err: unknown) {
      const msg = (err as Error)?.message || t('whatsapp.error')
      setStep('error')
      setErrorMessage(msg)
      toast.error(msg)
      onError?.(msg)
    }
  }

  if (currentStatus === 'connected' && step === 'idle') {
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

  if (step === 'success') {
    return (
      <div className={cn('rounded-lg bg-primary/5 p-4 space-y-2', compactBox && 'p-3 text-sm', className)}>
        <div className="flex items-center gap-2 text-primary">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span className="font-medium text-sm">{t('whatsapp.connected')}</span>
        </div>
        <p className="text-xs text-muted-foreground pl-7">
          {t('auth.branding.feature1')}
        </p>
      </div>
    )
  }

  if (step === 'error') {
    return (
      <div className={cn('space-y-3', className)}>
        <Alert variant="destructive">
          <XCircle className="h-4 w-4" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
        <Button
          onClick={() => { setStep('idle'); setErrorMessage(null) }}
          variant="outline"
          className="w-full"
        >
          {t('offline.retry')}
        </Button>
      </div>
    )
  }

  if (!showManual) {
    return (
      <div className={cn('space-y-4', compactBox && 'space-y-3', className)}>
        <WhatsAppEmbeddedSignup
          onSuccess={onSuccess}
          onError={onError}
        />
        <button
          type="button"
          onClick={() => setShowManual(true)}
          className="w-full text-xs text-muted-foreground text-center underline hover:text-foreground transition-colors"
        >
          Conectar manualmente (administradores)
        </button>
      </div>
    )
  }

  const isConnecting = step === 'connecting'

  return (
    <div className={cn('space-y-4', compactBox && 'space-y-3', className)}>
      <div className="space-y-1.5">
        <Label htmlFor="whatsapp-phone">
          {t('settings.automation.phone')}
        </Label>
        <Input
          id="whatsapp-phone"
          placeholder="+55 21 99999-9999"
          value={phoneNumber}
          onChange={e => setPhoneNumber(e.target.value)}
          disabled={isConnecting}
          type="tel"
          autoComplete="tel"
        />
        <p className="text-xs text-muted-foreground">
          {t('settings.automation.phoneInvalid')}
        </p>
      </div>

      {errorMessage && !isConnecting && (
        <Alert variant="destructive">
          <XCircle className="h-4 w-4" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      <Button
        onClick={handleConnect}
        disabled={isConnecting}
        className="w-full gap-2"
        size={compactBox ? 'sm' : 'default'}
      >
        {isConnecting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <FaWhatsapp className="h-4 w-4" />
        )}
        {isConnecting ? t('notifications.loading') : t('whatsapp.connect')}
      </Button>
    </div>
  )
}
