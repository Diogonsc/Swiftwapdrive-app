import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { CheckCircle2, FaWhatsapp, Loader2, XCircle } from '@/lib/icons'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { cn } from '@/lib/utils'
import { useFacebookSDK } from '@/hooks/useFacebookSDK'

type ConnectStep = 'idle' | 'opening' | 'processing' | 'saving' | 'success' | 'error'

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
  const [step, setStep] = useState<ConnectStep>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const metaAppId = import.meta.env.VITE_META_APP_ID || ''
  const metaConfigId = import.meta.env.VITE_META_CONFIG_ID || ''
  const { isLoaded: sdkReady, error: sdkError } = useFacebookSDK({ appId: metaAppId })
  const compactBox = variant === 'compact'

  const handleConnect = () => {
    setErrorMessage(null)

    if (!metaConfigId) {
      const msg = 'META_CONFIG_ID não configurado no ambiente.'
      setErrorMessage(msg)
      onError?.(msg)
      return
    }

    if (!sdkReady || !window.FB) {
      setErrorMessage('Facebook SDK ainda carregando. Aguarde um momento e tente novamente.')
      return
    }

    if (window.location.protocol !== 'https:') {
      const msg =
        'O login Meta só funciona em HTTPS. Em desenvolvimento use a URL https:// do Vite (porta 8080) e aceite o certificado no navegador.'
      setErrorMessage(msg)
      onError?.(msg)
      toast.error(msg)
      return
    }

    setStep('opening')

    // FB.login exige callback síncrono (não async); o SDK rejeita AsyncFunction.
    const processFacebookLogin = async (response: {
      authResponse?: { code?: string; accessToken?: string; userID?: string }
    }) => {
      if (!response.authResponse?.code) {
        setStep('idle')
        return
      }

      try {
        setStep('processing')

        const {
          data: { session },
        } = await supabase.auth.getSession()
        if (!session) throw new Error('Sessão expirada. Faça login novamente.')

        const { data, error } = await supabase.functions.invoke('meta-embedded-signup', {
          body: {
            code: response.authResponse.code,
          },
        })

        if (error) throw new Error(error.message || 'Erro ao processar autorização')
        if (!data?.success) throw new Error(data?.error || 'Falha ao conectar WhatsApp')

        setStep('success')
        toast.success(`WhatsApp ${data.display_phone_number} conectado com sucesso!`)
        onSuccess?.({
          phone_number: data.display_phone_number,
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

    window.FB.login(
      (response) => {
        void processFacebookLogin(response)
      },
      {
        config_id: metaConfigId,
        response_type: 'code',
        override_default_response_type: true,
        extras: {
          setup: {},
          featureName: 'whatsapp_embedded_signup',
          sessionInfoVersion: '3',
        },
      },
    )
  }

  if (currentStatus === 'connected' && step === 'idle') {
    return (
      <div
        className={cn(
          'rounded-lg bg-primary/5 p-4 space-y-2',
          compactBox && 'p-3 text-sm',
          className,
        )}
      >
        <div className="flex items-center gap-2 text-primary">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span className="font-medium text-sm">WhatsApp conectado</span>
          <Badge variant="default" className="ml-auto">
            Ativo
          </Badge>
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
          Seus clientes já podem enviar arquivos para o seu número e eles serão salvos automaticamente no seu
          Google Drive.
        </p>
      </div>
    )
  }

  if (step === 'error') {
    return (
      <div className={cn('space-y-3', compactBox && 'max-w-md', className)}>
        <Alert variant="destructive">
          <XCircle className="h-4 w-4" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
        <Button
          onClick={() => {
            setStep('idle')
            setErrorMessage(null)
          }}
          variant="outline"
          className="w-full"
        >
          Tentar novamente
        </Button>
      </div>
    )
  }

  const isProcessing = step === 'opening' || step === 'processing' || step === 'saving'

  const getButtonLabel = () => {
    if (step === 'opening') return 'Abrindo Facebook...'
    if (step === 'processing') return 'Conectando WhatsApp...'
    if (step === 'saving') return 'Salvando...'
    return 'Conectar WhatsApp Business'
  }

  return (
    <div className={cn('space-y-4', compactBox && 'max-w-md space-y-3', className)}>
      <div
        className={cn(
          'rounded-lg border bg-muted/30 p-4 space-y-2 text-sm',
          compactBox && 'p-3 text-xs space-y-1.5',
        )}
      >
        <p className="font-medium">Como funciona:</p>
        <ol className="space-y-1.5 text-muted-foreground list-decimal list-inside">
          <li>Clique em &quot;Conectar WhatsApp Business&quot;</li>
          <li>Faça login com o Facebook da sua empresa</li>
          <li>Selecione seu número WhatsApp Business</li>
          <li>Autorize o acesso — pronto!</li>
        </ol>
        <p className={cn('text-xs text-muted-foreground', compactBox && 'text-[11px]')}>
          🔒 Autorização segura via Meta — sem senhas ou tokens manuais
        </p>
      </div>

      {errorMessage && !isProcessing && (
        <Alert variant="destructive">
          <XCircle className="h-4 w-4" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      <Button
        onClick={handleConnect}
        disabled={isProcessing || !sdkReady}
        className="w-full gap-2"
        size={compactBox ? 'sm' : 'default'}
      >
        {isProcessing ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <FaWhatsapp className="h-4 w-4" />
        )}
        {getButtonLabel()}
      </Button>

      {(sdkError || (!sdkReady && !isProcessing)) && (
        <p className="text-xs text-center text-muted-foreground">
          {sdkError || 'Carregando SDK do Facebook...'}
        </p>
      )}
    </div>
  )
}
