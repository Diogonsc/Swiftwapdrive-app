import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { CheckCircle2, FaWhatsapp, Loader2, XCircle } from '@/lib/icons'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { cn } from '@/lib/utils'

type ConnectStep = 'idle' | 'connecting' | 'success' | 'error'

interface WhatsAppConnectButtonProps {
  onSuccess?: (data: { phone_number?: string; status: string }) => void
  onError?: (error: string) => void
  className?: string
  variant?: 'default' | 'compact'
  currentStatus?: 'connected' | 'disconnected' | 'pending' | 'error'
  connectedNumber?: string
}

// Formata número removendo caracteres não numéricos e garantindo formato E.164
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
  const [step, setStep] = useState<ConnectStep>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [phoneNumber, setPhoneNumber] = useState('')
  const compactBox = variant === 'compact'

  const handleConnect = async () => {
    setErrorMessage(null)

    const rawPhone = phoneNumber.trim()
    if (!rawPhone) {
      setErrorMessage('Informe seu número de WhatsApp Business.')
      return
    }

    const formattedPhone = formatPhoneNumber(rawPhone)

    // Validação básica: mínimo 12 dígitos com +55
    if (formattedPhone.replace(/\D/g, '').length < 12) {
      setErrorMessage('Número inválido. Use o formato: +55 21 99999-9999')
      return
    }

    try {
      setStep('connecting')

      const { data: { session } } = await supabase.auth.getSession()
      if (!session) throw new Error('Sessão expirada. Faça login novamente.')

      const { data, error } = await supabase.functions.invoke('meta-embedded-signup', {
        body: { phoneNumber: formattedPhone },
      })

      if (error) throw new Error(error.message || 'Erro ao conectar WhatsApp')
      if (!data?.success) throw new Error(data?.error || 'Falha ao conectar WhatsApp')

      setStep('success')
      toast.success(`WhatsApp ${data.display_phone_number || formattedPhone} conectado!`)
      onSuccess?.({
        phone_number: data.display_phone_number || formattedPhone,
        status: 'connected',
      })
    } catch (err: unknown) {
      const msg = (err as Error)?.message || 'Erro ao conectar. Tente novamente.'
      setStep('error')
      setErrorMessage(msg)
      toast.error(msg)
      onError?.(msg)
    }
  }

  // Já conectado
  if (currentStatus === 'connected' && step === 'idle') {
    return (
      <div className={cn('rounded-lg bg-primary/5 p-4 space-y-2', compactBox && 'p-3 text-sm', className)}>
        <div className="flex items-center gap-2 text-primary">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span className="font-medium text-sm">WhatsApp conectado</span>
          <Badge variant="default" className="ml-auto">Ativo</Badge>
        </div>
        {connectedNumber && (
          <p className="text-xs text-muted-foreground pl-7">
            Número: <span className="font-mono font-medium">{connectedNumber}</span>
          </p>
        )}
        <p className="text-xs text-muted-foreground pl-7">
          Mídias recebidas neste número são salvas automaticamente no Google Drive.
        </p>
      </div>
    )
  }

  if (step === 'success') {
    return (
      <div className={cn('rounded-lg bg-primary/5 p-4 space-y-2', compactBox && 'p-3 text-sm', className)}>
        <div className="flex items-center gap-2 text-primary">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span className="font-medium text-sm">WhatsApp conectado com sucesso!</span>
        </div>
        <p className="text-xs text-muted-foreground pl-7">
          Seus clientes já podem enviar arquivos para o seu número e eles serão
          salvos automaticamente no Google Drive.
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
          Tentar novamente
        </Button>
      </div>
    )
  }

  const isConnecting = step === 'connecting'

  return (
    <div className={cn('space-y-4', compactBox && 'space-y-3', className)}>
      {/* Campo único — número do WhatsApp */}
      <div className="space-y-1.5">
        <Label htmlFor="whatsapp-phone">
          Número do WhatsApp Business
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
          Digite o número com DDD que está cadastrado no WhatsApp Business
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
        {isConnecting ? 'Conectando...' : 'Conectar WhatsApp Business'}
      </Button>
    </div>
  )
}
