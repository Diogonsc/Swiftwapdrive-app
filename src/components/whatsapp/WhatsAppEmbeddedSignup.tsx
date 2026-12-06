import { useEffect, useRef, useState } from 'react'
import { useIsAdmin } from '@/hooks/useIsAdmin'
import { useFacebookSDK } from '@/hooks/useFacebookSDK'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { FaWhatsapp, Loader2, CheckCircle2, XCircle } from '@/lib/icons'
import { supabase } from '@/integrations/supabase/client'
import { cn } from '@/lib/utils'

interface WhatsAppEmbeddedSignupProps {
  onSuccess?: (data: { phone_number?: string; status: string }) => void
  onError?: (error: string) => void
  className?: string
}

type Session = { phoneNumberId: string; wabaId: string; event: string }

export function WhatsAppEmbeddedSignup({ onSuccess, onError, className }: WhatsAppEmbeddedSignupProps) {
  const appId = import.meta.env.VITE_META_APP_ID as string | undefined
  const configId = import.meta.env.VITE_META_CONFIG_ID as string | undefined
  const { isLoaded, error: sdkError } = useFacebookSDK({ appId: appId ?? '' })
  const [choice, setChoice] = useState<'existing' | 'new'>('existing')
  const [pin, setPin] = useState('')
  const [step, setStep] = useState<'idle' | 'connecting' | 'pending' | 'success' | 'error'>('idle')
  const { isAdmin } = useIsAdmin()
  const [pilotEnabled, setPilotEnabled] = useState(false)
  const coexistenceEnabled = import.meta.env.VITE_META_COEXISTENCE_ENABLED === 'true' || pilotEnabled
  const [errorMessage, setErrorMessage] = useState('')
  const session = useRef<Session | null>(null)
  const code = useRef<string | null>(null)
  const submitted = useRef(false)
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null)
  const completeRef = useRef<() => void>(() => {})
  const onSuccessRef = useRef(onSuccess)
  onSuccessRef.current = onSuccess

  useEffect(() => {
    if (!isAdmin) { setPilotEnabled(false); return }
    let active = true
    void supabase.functions.invoke('meta-embedded-signup', { body: { action: 'capabilities' } }).then(({ data, error }) => {
      if (active) setPilotEnabled(!error && data?.coexistence_enabled === true)
    })
    return () => { active = false }
  }, [isAdmin])

  completeRef.current = () => {
    if (!code.current || !session.current || submitted.current) return
    const result = session.current
    if ((choice === 'new' && result.event !== 'FINISH') || (choice === 'existing' && result.event !== 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING')) {
      setStep('error')
      setErrorMessage('Este tipo de conexão ainda não está disponível. Procure o suporte para continuar com segurança.')
      return
    }
    submitted.current = true
    if (timeout.current) clearTimeout(timeout.current)
    void (async () => {
      try {
        const { data, error } = await supabase.functions.invoke('meta-embedded-signup', {
          body: { code: code.current, phoneNumberId: result.phoneNumberId, wabaId: result.wabaId, signupType: choice === 'existing' ? 'business_app' : 'cloud_api', ...(choice === 'new' ? { pin } : {}) },
        })
        if (error) {
          let message = 'Não foi possível concluir a conexão. Tente novamente ou contate o suporte.'
          if (error.context instanceof Response) {
            const payload = await error.context.json().catch(() => null)
            if (payload?.error) message = payload.error
          }
          throw new Error(message)
        }
        if (!data?.success) throw new Error(data?.error || 'Não foi possível concluir a conexão.')
        code.current = null
        setPin('')
        if (data.status === 'pending') { setStep('pending'); return }
        setStep('success')
        onSuccess?.({ phone_number: data.display_phone_number, status: 'connected' })
      } catch (error) {
        code.current = null
        const message = error instanceof Error ? error.message : 'Não foi possível concluir a conexão.'
        setErrorMessage(message)
        setStep('error')
        onError?.(message)
      }
    })()
  }

  useEffect(() => {
    const handleMessage = (message: MessageEvent) => {
      let origin: URL
      try { origin = new URL(message.origin) } catch { return }
      if (origin.protocol !== 'https:' || (origin.hostname !== 'facebook.com' && !origin.hostname.endsWith('.facebook.com'))) return
      try {
        const payload = typeof message.data === 'string' ? JSON.parse(message.data) : message.data
        if (payload?.type !== 'WA_EMBEDDED_SIGNUP') return
        if (payload.event === 'FINISH' || payload.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING') {
          session.current = { phoneNumberId: payload.data?.phone_number_id, wabaId: payload.data?.waba_id, event: payload.event }
          if (session.current.phoneNumberId && session.current.wabaId) completeRef.current()
        } else if (payload.event === 'CANCEL') {
          if (timeout.current) clearTimeout(timeout.current)
          setStep('idle')
        } else if (payload.event === 'ERROR') {
          if (timeout.current) clearTimeout(timeout.current)
          setErrorMessage('A Meta não conseguiu concluir esta etapa. Confira os dados e tente novamente.')
          setStep('error')
        }
      } catch { /* Ignore unrelated messages. */ }
    }
    window.addEventListener('message', handleMessage)
    return () => { window.removeEventListener('message', handleMessage); if (timeout.current) clearTimeout(timeout.current) }
  }, [])

  useEffect(() => {
    if (step !== 'pending' || !session.current?.phoneNumberId) return
    const phoneId = session.current.phoneNumberId
    let active = true
    const check = async () => {
      const { data, error } = await supabase.from('whatsapp_connections').select('status, label').eq('phone_number_id', phoneId).maybeSingle()
      if (!active || error || !data) return
      if (data.status === 'connected') {
        setStep('success')
        onSuccessRef.current?.({ status: 'connected' })
      } else if (data.status === 'error' || data.status === 'disconnected') {
        setErrorMessage('A conexão precisa de atenção. Entre em contato com o suporte antes de tentar novamente.')
        setStep('error')
      }
    }
    const interval = setInterval(() => void check(), 5000)
    return () => { active = false; clearInterval(interval) }
  }, [step])

  const start = () => {
    if (!appId || !configId || !isLoaded || !window.FB) {
      setErrorMessage('A conexão com a Meta está indisponível. Atualize a página ou entre em contato com o suporte.')
      setStep('error')
      return
    }
    if (choice === 'new' && !/^\d{6}$/.test(pin)) { setErrorMessage('Crie um PIN de seis dígitos para a verificação em duas etapas.'); return }
    session.current = null
    code.current = null
    submitted.current = false
    setErrorMessage('')
    setStep('connecting')
    try {
      window.FB.login((response) => {
        if (!response.authResponse?.code) {
          setStep('error')
          setErrorMessage('A autorização não foi concluída. Na última tela da Meta, selecione Concluir e tente novamente.')
          return
        }
        code.current = response.authResponse.code
        completeRef.current()
        if (!submitted.current) timeout.current = setTimeout(() => {
          code.current = null
          setStep('error')
          setErrorMessage('A Meta não retornou os dados do número. Tente novamente e conclua todas as etapas.')
        }, 15000)
      }, { config_id: configId, response_type: 'code', override_default_response_type: true, extras: { setup: {}, version: 'v4', sessionInfoVersion: '3', ...(choice === 'existing' ? { featureType: 'whatsapp_business_app_onboarding' } : {}) } })
    } catch {
      setStep('error')
      setErrorMessage('Não foi possível abrir a Meta. Verifique se o navegador permite janelas pop-up.')
    }
  }

  if (step === 'pending') return <Alert><Loader2 className="h-4 w-4 animate-spin" /><AlertDescription>A Meta está sincronizando a conta. Mantenha o WhatsApp Business aberto e conectado à internet. Acompanhe o estado em Conexões; se demorar, fale com o suporte.</AlertDescription></Alert>

  if (step === 'success') return <div className={cn('rounded-lg bg-primary/5 p-4 space-y-2', className)}><div className="flex items-center gap-2 text-primary"><CheckCircle2 className="h-5 w-5" /><span className="font-medium">Autorização concluída</span></div><p className="text-sm text-muted-foreground">Agora conecte o Google Drive e envie um arquivo de outro número para testar a sincronização.</p></div>

  return <div className={cn('space-y-4', className)}>
    <div className="space-y-2">
      <p className="text-sm font-medium">Como você usa este número?</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button type="button" variant={choice === 'existing' ? 'default' : 'outline'} onClick={() => setChoice('existing')}>Já uso WhatsApp Business</Button>
        <Button type="button" variant={choice === 'new' ? 'default' : 'outline'} onClick={() => setChoice('new')}>Tenho um número novo</Button>
      </div>
    </div>
    {choice === 'existing' && !coexistenceEnabled ? <Alert><AlertDescription>A conexão com o mesmo número do aplicativo Business está em preparação. Para proteger suas conversas, fale com o suporte antes de iniciar. Não exclua sua conta nem desconecte outros serviços.</AlertDescription></Alert> : <>
      {choice === 'existing' ? <Alert><AlertDescription>Tenha acesso à conta Meta da empresa e ao WhatsApp Business atualizado. A Meta pode desativar mensagens temporárias, visualização única e listas de transmissão, além de desvincular aparelhos conectados. Seus grupos permanecem no aplicativo, mas não são sincronizados. No celular, confirme a conexão e mantenha o aplicativo aberto durante a sincronização.</AlertDescription></Alert> : <>
      <div className="rounded-lg border bg-muted/30 p-4 text-sm space-y-2">
        <p className="font-medium">Antes de começar</p>
        <ol className="list-decimal space-y-1 pl-5 text-muted-foreground"><li>Tenha um número disponível para receber SMS ou ligação.</li><li>Acesse sua conta da Meta e escolha ou crie o portfólio da empresa.</li><li>Na janela da Meta, autorize o SwiftWapDrive e confirme o número.</li></ol>
        <p className="text-muted-foreground">Se o número já usa WhatsApp ou outra plataforma, procure o suporte antes de continuar.</p>
      </div>
      <div className="space-y-2"><Label htmlFor="whatsapp-register-pin">PIN de seis dígitos</Label><Input id="whatsapp-register-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} /><p className="text-xs text-muted-foreground">Escolha e guarde este PIN de verificação em duas etapas do número. Ele pode ser necessário para gerenciar o número depois.</p></div></>}
      {errorMessage && <Alert variant="destructive"><XCircle className="h-4 w-4" /><AlertDescription>{errorMessage}</AlertDescription></Alert>}
      {sdkError && <p className="text-sm text-destructive">Não foi possível carregar a Meta. Verifique sua conexão e atualize a página.</p>}
      <Button onClick={start} disabled={step === 'connecting' || !isLoaded || !!sdkError} className="w-full gap-2">{step === 'connecting' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FaWhatsapp className="h-4 w-4" />}{step === 'connecting' ? 'Concluindo conexão...' : 'Conectar com a Meta'}</Button>
      <p className="text-center text-xs text-muted-foreground">A autorização acontece em uma janela segura da Meta.</p>
    </>}
  </div>
}
