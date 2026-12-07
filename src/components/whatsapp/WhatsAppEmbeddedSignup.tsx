import { useEffect, useRef, useState } from 'react'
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
  // Coexistência é o fluxo principal: 90% dos clientes usam o mesmo
  // número do dia a dia no WhatsApp Business e querem continuar
  // falando com os clientes por ele, enquanto o Swiftwapdrive salva
  // os arquivos no Drive. Número novo é o caminho alternativo.
  const [choice, setChoice] = useState<'existing' | 'new'>('existing')
  const [pin, setPin] = useState('')

  const generatePin = () => {
    // PIN de 6 dígitos para a verificação em duas etapas do número.
    // O usuário pode trocar por um PIN próprio antes de conectar.
    const next = String(Math.floor(100000 + Math.random() * 900000))
    setPin(next)
  }
  const [step, setStep] = useState<'idle' | 'connecting' | 'pending' | 'success' | 'error'>('idle')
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
    let active = true
    void supabase.functions.invoke('meta-embedded-signup', { body: { action: 'capabilities' } }).then(({ data, error }) => {
      if (active) setPilotEnabled(!error && data?.coexistence_enabled === true)
    })
    return () => { active = false }
  }, [])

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
          // Cancelar não altera nada: explica e deixa tentar de novo,
          // em vez de voltar ao início em silêncio.
          setErrorMessage('Você fechou a janela da Meta. Nada foi alterado — tente novamente quando quiser.')
          setStep('error')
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
    {/* Passo 1 de 3: escolha. O resto acontece na janela da Meta. */}
    <ol className="grid grid-cols-3 gap-2 text-center text-xs font-medium" aria-label="Etapas da conexão">
      <li className="rounded-lg border bg-primary/10 p-2 text-primary">1. Escolha o número</li>
      <li className="rounded-lg border bg-muted/40 p-2 text-muted-foreground">2. Autorize na Meta</li>
      <li className="rounded-lg border bg-muted/40 p-2 text-muted-foreground">3. Pronto</li>
    </ol>

    {!coexistenceEnabled && <p className="text-xs text-muted-foreground">Coexistência em liberação pela Meta — se a sua conta ainda não estiver liberada, a conexão vai avisar.</p>}
    <div className="space-y-2">
      <p className="text-sm font-medium">Qual número você vai conectar?</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button type="button" variant={choice === 'existing' ? 'default' : 'outline'} onClick={() => { setChoice('existing'); setErrorMessage('') }} className="h-auto flex-col items-start gap-1 py-3 text-left">
          <span>Já uso WhatsApp Business</span>
          <span className="text-xs font-normal opacity-80">Recomendado — mesmo número do dia a dia</span>
        </Button>
        <Button type="button" variant={choice === 'new' ? 'default' : 'outline'} onClick={() => { setChoice('new'); setErrorMessage('') }} className="h-auto flex-col items-start gap-1 py-3 text-left">
          <span>Tenho um número novo</span>
          <span className="text-xs font-normal opacity-80">Número só para o Swiftwapdrive</span>
        </Button>
      </div>
    </div>

    {(
      <>
        {choice === 'existing' ? (
          <div className="space-y-3">
            <div className="rounded-lg border bg-muted/30 p-4 text-sm space-y-2">
              <p className="font-medium">Você continua falando com seus clientes no mesmo número</p>
              <p className="text-muted-foreground">Exemplo: o advogado pede documento, áudio, imagem ou vídeo ao cliente na conversa de sempre, e o Swiftwapdrive salva tudo organizado no Google Drive, sem trabalho manual.</p>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                <li>Tenha acesso à conta Meta da empresa e ao WhatsApp Business atualizado.</li>
                <li>No celular, confirme a conexão e mantenha o aplicativo aberto durante a sincronização.</li>
                <li>Seus grupos ficam no aplicativo e não são sincronizados.</li>
              </ul>
            </div>
            <Alert><AlertDescription>Antes de conectar: a Meta pode desativar mensagens temporárias, visualização única e listas de transmissão, além de desvincular aparelhos conectados. Não exclua sua conta nem desconecte outros serviços. Se a Meta ainda não liberou a coexistência para a sua conta, a conexão vai avisar e o suporte ajuda.</AlertDescription></Alert>
          </div>
        ) : (
          <>
            <div className="rounded-lg border bg-muted/30 p-4 text-sm space-y-2">
              <p className="font-medium">Antes de começar, só 3 coisas:</p>
              <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
                <li>Um número que possa receber SMS ou ligação.</li>
                <li>Sua conta da Meta que administra a empresa.</li>
                <li>Na janela da Meta, autorize o SwiftWapDrive e confirme o número.</li>
              </ol>
            </div>
            <div className="space-y-2">
              <Label htmlFor="whatsapp-register-pin">PIN de seis dígitos</Label>
              <div className="flex gap-2">
                <Input id="whatsapp-register-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} />
                <Button type="button" variant="outline" onClick={generatePin}>Gerar PIN</Button>
              </div>
              <p className="text-xs text-muted-foreground">Guarde este PIN de verificação em duas etapas do número. Ele pode ser necessário para gerenciar o número depois.</p>
            </div>
          </>
        )}
        {errorMessage && <Alert variant="destructive"><XCircle className="h-4 w-4" /><AlertDescription>{errorMessage}</AlertDescription></Alert>}
        {sdkError && <p className="text-sm text-destructive">Não foi possível carregar a Meta. Verifique sua conexão e atualize a página.</p>}
        {!isLoaded && !sdkError && <p className="text-sm text-muted-foreground">Carregando a Meta…</p>}
        <Button onClick={start} disabled={step === 'connecting' || !isLoaded || !!sdkError} className="w-full gap-2">{step === 'connecting' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FaWhatsapp className="h-4 w-4" />}{step === 'connecting' ? 'Concluindo conexão...' : step === 'error' ? 'Tentar novamente — Conectar com a Meta' : 'Conectar com a Meta'}</Button>
        <p className="text-center text-xs text-muted-foreground">A autorização acontece em uma janela segura da Meta. Depois, é só conectar o Google Drive e testar.</p>
      </>
    )}
  </div>
}
