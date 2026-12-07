import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WhatsAppEmbeddedSignup } from '@/components/whatsapp/WhatsAppEmbeddedSignup'

const invoke = vi.hoisted(() => vi.fn())
const queryStatus = vi.hoisted(() => vi.fn())
const adminState = vi.hoisted(() => ({ isAdmin: false }))
vi.mock('@/hooks/useIsAdmin', () => ({ useIsAdmin: () => adminState }))
vi.mock('@/hooks/useFacebookSDK', () => ({ useFacebookSDK: () => ({ isLoaded: true, error: null }) }))
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke }, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: queryStatus }) }) }) } }))

describe('conexão WhatsApp', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_META_APP_ID', '123')
    vi.stubEnv('VITE_META_CONFIG_ID', '456')
    adminState.isAdmin = false
    invoke.mockReset()
    queryStatus.mockReset()
    queryStatus.mockResolvedValue({ data: { status: 'pending' }, error: null })
    invoke.mockResolvedValue({ data: { success: true, display_phone_number: '+55 11 99999-9999' }, error: null })
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

  it('começa pela coexistência, com botão de conectar e aviso de consentimento', () => {
    render(<WhatsAppEmbeddedSignup />)
    expect(screen.getByText(/você continua falando com seus clientes/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /conectar com a meta/i })).toBeInTheDocument()
  })

  it('gera um PIN de seis dígitos no fluxo de número novo', () => {
    render(<WhatsAppEmbeddedSignup />)
    fireEvent.click(screen.getByRole('button', { name: /tenho um número novo/i }))
    fireEvent.click(screen.getByRole('button', { name: /gerar pin/i }))
    const pin = screen.getByLabelText(/pin de seis dígitos/i) as HTMLInputElement
    expect(pin.value).toMatch(/^\d{6}$/)
  })

  it('orienta sobre o PIN antes de autorizar um número novo', () => {
    render(<WhatsAppEmbeddedSignup />)
    fireEvent.click(screen.getByRole('button', { name: /tenho um número novo/i }))
    expect(screen.getByLabelText(/pin de seis dígitos/i)).toBeInTheDocument()
    expect(screen.getByText(/guarde este PIN/i)).toBeInTheDocument()
  })

  it('aguarda os dados da Meta mesmo quando o código chega primeiro', async () => {
    let callback: (response: { authResponse?: { code?: string } }) => void = () => {}
    window.FB = { init: vi.fn(), login: vi.fn((cb) => { callback = cb }) }
    const success = vi.fn()
    render(<WhatsAppEmbeddedSignup onSuccess={success} />)
    fireEvent.click(screen.getByRole('button', { name: /tenho um número novo/i }))
    fireEvent.change(screen.getByLabelText(/pin de seis dígitos/i), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: /conectar com a meta/i }))
    callback({ authResponse: { code: 'authorization-code' } })
    expect(invoke).not.toHaveBeenCalledWith('meta-embedded-signup', expect.objectContaining({ body: expect.objectContaining({ code: expect.any(String) }) }))
    window.dispatchEvent(new MessageEvent('message', { origin: 'https://www.facebook.com', data: JSON.stringify({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { phone_number_id: '111', waba_id: '222' } }) }))
    await waitFor(() => expect(success).toHaveBeenCalled())
    expect(invoke).toHaveBeenCalledWith('meta-embedded-signup', { body: { code: 'authorization-code', phoneNumberId: '111', wabaId: '222', signupType: 'cloud_api', pin: '123456' } })
  })
  it('mantém a coexistência pendente até confirmação da sincronização', async () => {
    vi.stubEnv('VITE_META_COEXISTENCE_ENABLED', 'true')
    invoke.mockResolvedValue({ data: { success: true, status: 'pending' }, error: null })
    let callback: (response: { authResponse?: { code?: string } }) => void = () => {}
    const login = vi.fn((cb, _options?: { extras?: { featureType?: string } }) => { callback = cb })
    window.FB = { init: vi.fn(), login }
    const success = vi.fn()
    render(<WhatsAppEmbeddedSignup onSuccess={success} />)
    fireEvent.click(screen.getByRole('button', { name: /já uso whatsapp business/i }))
    fireEvent.click(screen.getByRole('button', { name: /conectar com a meta/i }))
    expect(login.mock.calls[0][1]?.extras?.featureType).toBe('whatsapp_business_app_onboarding')
    window.dispatchEvent(new MessageEvent('message', { origin: 'https://www.facebook.com', data: JSON.stringify({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING', data: { phone_number_id: '111', waba_id: '222' } }) }))
    callback({ authResponse: { code: 'code' } })
    await waitFor(() => expect(screen.getByText(/Meta está sincronizando/i)).toBeInTheDocument())
    expect(success).not.toHaveBeenCalled()
    expect(invoke).toHaveBeenCalledWith('meta-embedded-signup', expect.objectContaining({ body: expect.objectContaining({ signupType: 'business_app' }) }))
  })

  it('atualiza a tela quando a sincronização pendente termina', async () => {
    vi.stubEnv('VITE_META_COEXISTENCE_ENABLED', 'true')
    invoke.mockResolvedValue({ data: { success: true, status: 'pending' }, error: null })
    let callback: (response: { authResponse?: { code?: string } }) => void = () => {}
    window.FB = { init: vi.fn(), login: vi.fn((cb) => { callback = cb }) }
    const success = vi.fn()
    vi.useFakeTimers()
    render(<WhatsAppEmbeddedSignup onSuccess={success} />)
    fireEvent.click(screen.getByRole('button', { name: /já uso whatsapp business/i }))
    fireEvent.click(screen.getByRole('button', { name: /conectar com a meta/i }))
    window.dispatchEvent(new MessageEvent('message', { origin: 'https://www.facebook.com', data: JSON.stringify({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING', data: { phone_number_id: '111', waba_id: '222' } }) }))
    await act(async () => { callback({ authResponse: { code: 'code' } }) })
    expect(screen.getByText(/Meta está sincronizando/i)).toBeInTheDocument()
    queryStatus.mockResolvedValue({ data: { status: 'connected' }, error: null })
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(success).toHaveBeenCalledWith({ status: 'connected' })
    expect(screen.getByText('Autorização concluída')).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('consulta o status da coexistência no servidor ao abrir', async () => {
    invoke.mockResolvedValue({ data: { coexistence_enabled: true }, error: null })
    render(<WhatsAppEmbeddedSignup />)
    expect(await screen.findByRole('button', { name: /conectar com a meta/i })).toBeInTheDocument()
    expect(invoke).toHaveBeenCalledWith('meta-embedded-signup', { body: { action: 'capabilities' } })
  })

})
