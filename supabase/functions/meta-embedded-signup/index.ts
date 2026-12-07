// Swiftwapdrive - Conecta WhatsApp Business pelo número de telefone
// O cliente informa apenas o número — o sistema busca o Phone Number ID

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getCorsHeaders } from '../_shared/cors.ts'

const META_APP_ID = Deno.env.get('META_APP_ID') || ''
const META_APP_SECRET = Deno.env.get('META_APP_SECRET') || ''
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

// Token global do System User — tem acesso a todos os clientes da plataforma
function getGlobalAccessToken(): string {
  const token = Deno.env.get('META_ACCESS_TOKEN') || ''
  if (!token) throw new Error('META_ACCESS_TOKEN não configurado. Contate o suporte.')
  return token
}

// Normaliza número para formato sem caracteres especiais para comparação
function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '')
}

async function findPhoneNumberId(
  phoneNumber: string,
  accessToken: string,
): Promise<{
  phoneNumberId: string
  wabaId: string
  displayPhone: string
  verifiedName: string
} | null> {
  const normalizedInput = normalizePhone(phoneNumber)

  // Usa WABA ID conhecido diretamente (não precisa de /me/businesses)
  const knownWabaId = Deno.env.get('META_WABA_ID') || ''
  if (!knownWabaId) {
    throw new Error('META_WABA_ID não configurado. Contate o suporte.')
  }

  // Busca números diretamente na WABA conhecida
  const numbersRes = await fetch(
    `https://graph.facebook.com/v21.0/${knownWabaId}/phone_numbers` +
      `?fields=id,display_phone_number,verified_name,quality_rating,status` +
      `&access_token=${accessToken}`,
  )

  if (!numbersRes.ok) {
    const errData = await numbersRes.json().catch(() => ({}))
    const errMsg = errData?.error?.message || numbersRes.status
    console.error('[META] Falha ao buscar números da WABA:', errMsg)
    throw new Error('Token de acesso inválido ou sem permissão para acessar a WABA.')
  }

  const numbersData = await numbersRes.json()
  const numbers = numbersData?.data || []

  console.log(`[META] Números encontrados na WABA: ${numbers.length}`)

  for (const num of numbers) {
    const normalizedNum = normalizePhone(num.display_phone_number || '')
    if (
      normalizedNum === normalizedInput ||
      normalizedNum.endsWith(normalizedInput.slice(-8)) ||
      normalizedInput.endsWith(normalizedNum.slice(-8))
    ) {
      return {
        phoneNumberId: num.id,
        wabaId: knownWabaId,
        displayPhone: num.display_phone_number,
        verifiedName: num.verified_name || 'WhatsApp Business',
      }
    }
  }

  return null
}

async function isAdminUser(
  supabase: ReturnType<typeof createClient<any>>,
  userId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)
    .eq('role', 'admin')
    .limit(1)
    .maybeSingle()
  return !error && !!data
}

// The business token must authorize the selected WABA and its phone number.
async function validateAssets(wabaId: string, phoneId: string, token: string) {
  let url: string | null = `https://graph.facebook.com/v25.0/${wabaId}/phone_numbers?fields=id,display_phone_number,verified_name&limit=100`
  while (url) {
    const response: Response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    if (!response.ok) throw new Error('Não foi possível verificar os dados autorizados na Meta. Tente conectar novamente.')
    const result = await response.json()
    const phone = (result.data || []).find((item: { id: string }) => item.id === phoneId)
    if (phone) return phone
    // Do not follow untrusted pagination URLs with a bearer token.
    const next = result.paging?.next
    if (next) {
      const parsed = new URL(next)
      if (parsed.origin !== 'https://graph.facebook.com' || parsed.pathname !== `/v25.0/${wabaId}/phone_numbers`) throw new Error('Resposta de paginação inválida da Meta.')
      url = parsed.toString()
    } else url = null
  }
  throw new Error('O número selecionado não pertence à conta autorizada. Tente novamente.')
}

async function graphPost(path: string, token: string, body?: Record<string, string>) {
  const response = await fetch(`https://graph.facebook.com/v25.0/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok || result.success !== true) {
    console.error('[META] Falha em etapa de configuração:', path.split('/').pop(), result?.error?.code)
    throw new Error('A Meta não concluiu a configuração do WhatsApp. Confira o número e o PIN ou entre em contato com o suporte.')
  }
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req)
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)

    // Autenticar usuário
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Não autorizado' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { data: { user }, error: authError } = await supabase.auth.getUser(
      authHeader.replace('Bearer ', ''),
    )

    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Sessão inválida' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const body = await req.json()
    const coexistenceEnabled = Deno.env.get('META_COEXISTENCE_ENABLED') === 'true'
    const pilotUsers = (Deno.env.get('META_COEXISTENCE_PILOT_USER_IDS') || '')
      .split(',').map((id) => id.trim()).filter(Boolean)
    const pilotEnabled = Deno.env.get('META_COEXISTENCE_PILOT') === 'true' &&
      (pilotUsers.includes(user.id) || await isAdminUser(supabase, user.id))
    if (body.action === 'capabilities') {
      return new Response(JSON.stringify({ coexistence_enabled: coexistenceEnabled || pilotEnabled }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    // Modo 1: número de telefone (novo fluxo simplificado)
    // Modo 2: código OAuth (Embedded Signup — quando aprovado pela Meta)
    const { phoneNumber, code, phoneNumberId: directPhoneId, wabaId: directWabaId, signupType, pin } = body as {
      phoneNumber?: string
      code?: string
      phoneNumberId?: string
      wabaId?: string
      signupType?: string
      pin?: string
    }

    let resolvedPhoneNumberId: string
    let resolvedWabaId: string
    let displayPhone: string
    let verifiedName: string
    let accessToken: string

    if (phoneNumber) {
      // ================================
      // MODO 1: Número de telefone
      // ================================
      const isAdmin = await isAdminUser(supabase, user.id)
      if (!isAdmin) {
        return new Response(
          JSON.stringify({
            success: false,
            error:
              'Conexão manual por número é restrita a administradores. ' +
              'Use o botão "Conectar WhatsApp Business" para conectar via Meta.',
          }),
          {
            status: 403,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          },
        )
      }

      console.log(`[META] Modo simplificado — número: ${phoneNumber}`)
      accessToken = getGlobalAccessToken()

      const found = await findPhoneNumberId(phoneNumber, accessToken)

      if (!found) {
        return new Response(
          JSON.stringify({
            success: false,
            error:
              'Número não encontrado na plataforma WhatsApp Business. ' +
              'Verifique se o número está correto e registrado no WhatsApp Business.',
          }),
          {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          },
        )
      }

      resolvedPhoneNumberId = found.phoneNumberId
      resolvedWabaId = found.wabaId
      displayPhone = found.displayPhone
      verifiedName = found.verifiedName
    } else if (code) {
      // ================================
      // MODO 2: Embedded Signup (OAuth)
      // Mantido para quando a Meta aprovar as permissões
      // ================================
      console.log(`[META] Modo Embedded Signup — código OAuth`)

      if (signupType !== 'cloud_api' && signupType !== 'business_app') throw new Error('Tipo de conexão inválido.')
      // Coexistência é o fluxo principal (90% dos clientes usam o mesmo
      // número do dia a dia). Não bloquear aqui: a Meta valida se o
      // número está no aplicativo Business (is_on_biz_app) e se a
      // sincronização foi aceita; se ela recusar, o erro chega ao
      // usuário e o suporte analisa antes de nova tentativa.
      // As flags META_COEXISTENCE_ENABLED / META_COEXISTENCE_PILOT
      // continuam disponíveis no 'capabilities' para exibir o status
      // no frontend, mas não bloqueiam mais a tentativa.
      if (!directPhoneId || !directWabaId || !/^\d+$/.test(directPhoneId) || !/^\d+$/.test(directWabaId)) {
        throw new Error('A Meta não retornou os dados do número. Conclua todas as etapas e tente novamente.')
      }
      if (signupType === 'cloud_api' && (!pin || !/^\d{6}$/.test(pin))) throw new Error('Informe um PIN de seis dígitos para o número.')
      if (!META_APP_ID || !META_APP_SECRET) throw new Error('A conexão com a Meta ainda não está configurada. Contate o suporte.')
      const params = new URLSearchParams({ client_id: META_APP_ID, client_secret: META_APP_SECRET, code })
      const tokenRes = await fetch(`https://graph.facebook.com/v25.0/oauth/access_token?${params}`)
      if (!tokenRes.ok) throw new Error('Não foi possível concluir a autorização da Meta. Tente conectar novamente.')
      const tokenData = await tokenRes.json()
      accessToken = tokenData.access_token
      if (!accessToken) throw new Error('A Meta não retornou a autorização necessária.')

      const phone = await validateAssets(directWabaId, directPhoneId, accessToken)
      // Never register an existing Business app number as a standard Cloud API number.
      const detailRes = await fetch(`https://graph.facebook.com/v25.0/${directPhoneId}?fields=is_on_biz_app`, { headers: { Authorization: `Bearer ${accessToken}` } })
      if (!detailRes.ok) throw new Error('Não foi possível confirmar o tipo do número. Contate o suporte antes de continuar.')
      const detail = await detailRes.json()
      if (signupType === 'cloud_api' && detail.is_on_biz_app !== false) throw new Error('Este número pode estar em uso no WhatsApp Business. Contate o suporte antes de continuar.')
      if (signupType === 'business_app' && detail.is_on_biz_app !== true) throw new Error('A Meta ainda não confirmou a conexão com o aplicativo Business. Contate o suporte.')
      resolvedPhoneNumberId = directPhoneId
      resolvedWabaId = directWabaId
      displayPhone = phone.display_phone_number || directPhoneId
      verifiedName = phone.verified_name || 'WhatsApp Business'

      // Check whether another customer already owns the active connection.
      const { data: existing, error: lookupError } = await supabase.from('whatsapp_connections')
        .select('user_id,status').eq('phone_number_id', directPhoneId).in('status', ['connected', 'pending']).maybeSingle()
      if (lookupError) throw new Error('Não foi possível verificar a conexão existente.')
      if (existing && existing.user_id !== user.id) throw new Error('Este número já está associado a outra conta. Contate o suporte.')
      if (existing) throw new Error('Já existe uma conexão para este número. Verifique seu estado ou contate o suporte.')
      if (signupType === 'business_app') {
        const { data: prior, error: priorError } = await supabase.from('whatsapp_connections').select('id').eq('user_id', user.id).eq('phone_number_id', directPhoneId).maybeSingle()
        if (priorError) throw new Error('Não foi possível verificar a conexão anterior.')
        if (prior) {
          const { data: priorSetup, error: setupError } = await supabase.from('whatsapp_coexistence_setup').select('connection_id').eq('connection_id', prior.id).maybeSingle()
          if (setupError || priorSetup) throw new Error('A conexão anterior precisa de análise do suporte antes de uma nova tentativa.')
        }
      }

    } else {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Informe o número de telefone.',
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      )
    }

    // Salva conexão no banco (tokens vão para whatsapp_connection_secrets)
    const { data: savedConnection, error: upsertError } = await supabase
      .from('whatsapp_connections')
      .upsert(
        {
          user_id: user.id,
          label: `${verifiedName} (${displayPhone})`,
          phone_number_id: resolvedPhoneNumberId,
          meta_phone_number_id: resolvedPhoneNumberId,
          meta_waba_id: resolvedWabaId.trim() || null,
          provider: 'meta',
          status: 'pending',
          connected_at: null,
          twilio_whatsapp_number: null,
          twilio_subaccount_sid: null,
        },
        { onConflict: 'user_id,phone_number_id' },
      )
      .select('id')
      .single()

    if (upsertError || !savedConnection?.id) {
      throw new Error(`Falha ao salvar: ${upsertError?.message || 'conexão sem id'}`)
    }

    const { error: secretsError } = await supabase.from('whatsapp_connection_secrets').upsert(
      {
        connection_id: savedConnection.id,
        meta_access_token: accessToken,
        twilio_account_sid: null,
        twilio_auth_token: null,
        twilio_subaccount_auth_token: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'connection_id' },
    )

    if (secretsError) {
      await supabase.from('whatsapp_connections').update({ status: 'error' }).eq('id', savedConnection.id).eq('user_id', user.id)
      throw new Error('Não foi possível salvar a autorização. Contate o suporte.')
    }

    if (code) {
      try {
        await graphPost(`${resolvedWabaId}/subscribed_apps`, accessToken)
        if (signupType === 'cloud_api') {
          await graphPost(`${resolvedPhoneNumberId}/register`, accessToken, { messaging_product: 'whatsapp', pin: pin! })
        } else {
          const { error: setupError } = await supabase.from('whatsapp_coexistence_setup').insert({ connection_id: savedConnection.id })
          if (setupError) throw new Error('Não foi possível iniciar a sincronização. Contate o suporte.')
          for (const [stateColumn, idColumn, syncType] of [
            ['contacts_state', 'contacts_request_id', 'smb_app_state_sync'],
            ['history_state', 'history_request_id', 'history'],
          ] as const) {
            // Mark before sending: a timeout is ambiguous and must never trigger a blind retry.
            const { data: claimed, error: claimError } = await supabase.from('whatsapp_coexistence_setup')
              .update({ [stateColumn]: 'dispatching', updated_at: new Date().toISOString() })
              .eq('connection_id', savedConnection.id).eq(stateColumn, 'not_started').select('connection_id').maybeSingle()
            if (claimError || !claimed) throw new Error('A sincronização precisa de atendimento do suporte.')
            const response = await fetch(`https://graph.facebook.com/v25.0/${resolvedPhoneNumberId}/smb_app_data`, {
              method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ messaging_product: 'whatsapp', sync_type: syncType }),
            })
            const result = await response.json().catch(() => ({}))
            if (!response.ok || !result.request_id) {
              await supabase.from('whatsapp_coexistence_setup').update({ [stateColumn]: 'failed', error_code: String(result?.error?.code || 'unknown') }).eq('connection_id', savedConnection.id)
              throw new Error('A Meta não concluiu a sincronização. Contate o suporte antes de tentar novamente.')
            }
            const { error: updateError } = await supabase.from('whatsapp_coexistence_setup').update({ [stateColumn]: 'accepted', [idColumn]: result.request_id, updated_at: new Date().toISOString() }).eq('connection_id', savedConnection.id)
            if (updateError) throw new Error('A sincronização precisa de atendimento do suporte.')
          }
        }
      } catch (error) {
        await supabase.from('whatsapp_connections').update({ status: 'error' }).eq('id', savedConnection.id).eq('user_id', user.id)
        throw error
      }
    }

    // Coexistence remains pending until its history webhook confirms completion.
    if (signupType === 'business_app') {
      const { data: setup } = await supabase.from('whatsapp_coexistence_setup').select('history_result').eq('connection_id', savedConnection.id).maybeSingle()
      if (!setup || !['complete', 'declined'].includes(setup.history_result)) {
        return new Response(JSON.stringify({ success: true, status: 'pending', display_phone_number: displayPhone }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      }
    }
    // Persist credentials before declaring the configuration complete.
    const { data: completed, error: statusError } = await supabase.from('whatsapp_connections')
      .update({ status: 'connected', connected_at: new Date().toISOString() })
      .eq('id', savedConnection.id).eq('user_id', user.id).eq('status', 'pending').select('id').maybeSingle()
    if (statusError) throw new Error('Não foi possível finalizar a conexão. Contate o suporte.')
    if (!completed) {
      const { data: current } = await supabase.from('whatsapp_connections').select('status').eq('id', savedConnection.id).eq('user_id', user.id).maybeSingle()
      if (current?.status !== 'connected') throw new Error('Não foi possível finalizar a conexão. Contate o suporte.')
    }

    console.log(`[META] Conectado: ${displayPhone} → user ${user.id}`)

    return new Response(
      JSON.stringify({
        success: true,
        status: 'connected',
        display_phone_number: displayPhone,
        verified_name: verifiedName,
        phone_number_id: resolvedPhoneNumberId,
        waba_id: resolvedWabaId,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    )
  } catch (err) {
    console.error('[META] Erro:', err)
    return new Response(
      JSON.stringify({
        success: false,
        error: (err as Error).message || 'Erro interno. Tente novamente.',
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    )
  }
})
