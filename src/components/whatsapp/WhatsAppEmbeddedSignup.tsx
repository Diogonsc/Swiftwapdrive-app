import { useCallback, useEffect, useRef, useState } from 'react'
import { useFacebookSDK } from '@/hooks/useFacebookSDK'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { FaWhatsapp, Loader2, CheckCircle2, XCircle } from '@/lib/icons'
import { toast } from 'sonner'
import { supabase } from '@/integrations/supabase/client'
import { cn } from '@/lib/utils'

interface WhatsAppEmbeddedSignupProps {
  onSuccess?: (data: { phone_number?: string; status: string }) => void
  onError?: (error: string) => void
  className?: string
}

type SignupStep = 'idle' | 'connecting' | 'success' | 'error'

type EmbeddedSignupSession = {
  phoneNumberId?: string
  wabaId?: string
}

export function WhatsAppEmbeddedSignup({
  onSuccess,
  onError,
  className,
}: WhatsAppEmbeddedSignupProps) {
  const META_APP_ID = import.meta.env.VITE_META_APP_ID as string | undefined
  const { isLoaded: sdkLoaded, error: sdkError } = useFacebookSDK({
    appId: META_APP_ID ?? '',
  })

  const [step, setStep] = useState<SignupStep>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const sessionRef = useRef<EmbeddedSignupSession>({})

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.origin.endsWith('facebook.com')) return

      try {
        const data = JSON.parse(event.data as string) as {
          type?: string
          event?: string
          data?: { phone_number_id?: string; waba_id?: string }
        }

        if (data.type !== 'WA_EMBEDDED_SIGNUP') return

        if (data.event === 'FINISH' && data.data) {
          sessionRef.current = {
            phoneNumberId: data.data.phone_number_id,
            wabaId: data.data.waba_id,
          }
        } else if (data.event === 'CANCEL') {
          setStep('idle')
        }
      } catch {
        // Mensagem não-JSON do iframe da Meta — ignorar
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [])

  const handleFBResponse = useCallback(async (response: {
    authResponse?: {
      code?: string
      extras?: { setup?: { phone_number_id?: string; waba_id?: string } }
    }
  }) => {
    if (!response.authResponse?.code) {
      setStep('idle')
      return
    }

    const code = response.authResponse.code
    const extras = response.authResponse?.extras
    const phoneNumberId =
      sessionRef.current.phoneNumberId ||
      extras?.setup?.phone_number_id
    const wabaId =
      sessionRef.current.wabaId ||
      extras?.setup?.waba_id

    try {
      if (!phoneNumberId) {
        throw new Error(
          'Não foi possível identificar o número WhatsApp. ' +
          'Certifique-se de selecionar um número durante o processo de conexão.',
        )
      }

      const { data, error } = await supabase.functions.invoke('meta-embedded-signup', {
        body: { code, phoneNumberId, wabaId },
      })

      if (error) throw new Error(error.message || 'Erro ao conectar WhatsApp')
      if (!data?.success) throw new Error(data?.error || 'Falha ao conectar WhatsApp')

      setStep('success')
      toast.success(`WhatsApp ${data.display_phone_number} conectado com sucesso!`)
      sessionRef.current = {}
      onSuccess?.({ phone_number: data.display_phone_number, status: 'connected' })
    } catch (err: unknown) {
      const msg = (err as Error)?.message || 'Erro ao conectar. Tente novamente.'
      setStep('error')
      setErrorMessage(msg)
      toast.error(msg)
      onError?.(msg)
    }
  }, [onSuccess, onError])

  const handleEmbeddedSignup = () => {
    if (!META_APP_ID) {
      setErrorMessage('META_APP_ID não configurado.')
      setStep('error')
      return
    }

    if (!sdkLoaded || !window.FB) {
      setErrorMessage(
        'Facebook SDK ainda carregando. Aguarde alguns segundos e tente novamente.',
      )
      setStep('error')
      return
    }

    sessionRef.current = {}
    setStep('connecting')
    setErrorMessage(null)

    try {
      window.FB.login(
        (response) => {
          void handleFBResponse(response)
        },
        {
          config_id: import.meta.env.VITE_META_CONFIG_ID ?? '',
          response_type: 'code',
          override_default_response_type: true,
          extras: {
            setup: {},
            featureName: 'whatsapp_embedded_signup',
            sessionInfoVersion: '3',
          },
        },
      )
    } catch (err: unknown) {
      const msg = (err as Error)?.message || 'Erro ao abrir o popup da Meta.'
      setStep('error')
      setErrorMessage(msg)
    }
  }

  if (step === 'success') {
    return (
      <div className={cn('rounded-lg bg-primary/5 p-4 space-y-2', className)}>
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
  const isSdkLoading = !sdkLoaded && !sdkError

  if (sdkError) {
    return (
      <Alert variant="destructive">
        <XCircle className="h-4 w-4" />
        <AlertDescription>
          Erro ao carregar o Facebook SDK. Verifique sua conexão e tente novamente.
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <div className={cn('space-y-3', className)}>
      <Button
        onClick={handleEmbeddedSignup}
        disabled={isConnecting || isSdkLoading}
        className="w-full gap-2"
        size="default"
      >
        {(isConnecting || isSdkLoading) ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <FaWhatsapp className="h-4 w-4" />
        )}
        {isSdkLoading
          ? 'Carregando...'
          : isConnecting
            ? 'Conectando...'
            : 'Conectar WhatsApp Business'}
      </Button>
      <p className="text-xs text-muted-foreground text-center">
        Você será redirecionado para autenticar com sua conta Meta Business
      </p>
    </div>
  )
}
