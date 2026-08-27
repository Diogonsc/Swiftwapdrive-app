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

async function fetchPhoneDetailsForMode2(
  phoneNumberId: string,
  accessToken: string,
): Promise<{
  displayPhone: string
  verifiedName: string
  wabaId: string | null
}> {
  const phoneRes = await fetch(
    `https://graph.facebook.com/v21.0/${phoneNumberId}` +
      `?fields=display_phone_number,verified_name,whatsapp_business_account`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  )
  const phoneData = phoneRes.ok ? await phoneRes.json() : {}
  const wabaAccount = phoneData.whatsapp_business_account
  const wabaId =
    (typeof wabaAccount === 'object' && wabaAccount?.id) ||
    (typeof wabaAccount === 'string' ? wabaAccount : null)

  return {
    displayPhone: phoneData.display_phone_number || phoneNumberId,
    verifiedName: phoneData.verified_name || 'WhatsApp Business',
    wabaId,
  }
}

async function isAdminUser(
  supabase: ReturnType<typeof createClient>,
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

async function tryEnableCoexistence(
  phoneNumberId: string,
  accessToken: string,
): Promise<void> {
  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${phoneNumberId}/register`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          pin: '000000', // PIN padrão — pode ser customizado
        }),
      },
    )
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      // Não bloquear o fluxo — Coexistence pode não estar disponível
      // para todos os números. Apenas logar.
      console.warn(
        '[COEXISTENCE] Registro não concluído (pode ser normal para números novos):',
        err?.error?.message || res.status,
      )
    } else {
      console.log('[COEXISTENCE] Número registrado com suporte a Coexistence')
    }
  } catch (err) {
    // Não bloquear o fluxo principal
    console.warn('[COEXISTENCE] Erro ao tentar habilitar Coexistence:', err)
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

    // Modo 1: número de telefone (novo fluxo simplificado)
    // Modo 2: código OAuth (Embedded Signup — quando aprovado pela Meta)
    const { phoneNumber, code, phoneNumberId: directPhoneId, wabaId: directWabaId } = body as {
      phoneNumber?: string
      code?: string
      phoneNumberId?: string
      wabaId?: string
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

      const tokenRes = await fetch(
        `https://graph.facebook.com/v21.0/oauth/access_token?` +
          `client_id=${META_APP_ID}&client_secret=${META_APP_SECRET}&code=${code}`,
      )

      if (!tokenRes.ok) {
        const err = await tokenRes.json().catch(() => ({}))
        throw new Error(`Falha ao trocar código: ${err.error?.message || tokenRes.status}`)
      }

      const tokenData = await tokenRes.json()
      const userToken = tokenData.access_token
      if (!userToken) {
        throw new Error('Resposta do OAuth não contém access_token.')
      }

      const longRes = await fetch(
        `https://graph.facebook.com/v21.0/oauth/access_token?` +
          `grant_type=fb_exchange_token&client_id=${META_APP_ID}` +
          `&client_secret=${META_APP_SECRET}&fb_exchange_token=${userToken}`,
      )
      if (!longRes.ok) {
        const err = await longRes.json().catch(() => ({}))
        throw new Error(
          `Falha ao obter token de longa duração: ${err.error?.message || longRes.status}`,
        )
      }
      const longData = await longRes.json()
      if (!longData.access_token && !userToken) {
        throw new Error('Resposta do exchange de token não contém access_token.')
      }
      accessToken = longData.access_token || userToken
      if (!longData.access_token) {
        console.warn('[META] Exchange long-lived sem access_token; usando token curto do OAuth.')
      }

      if (directPhoneId) {
        resolvedPhoneNumberId = directPhoneId
        const phoneDetails = await fetchPhoneDetailsForMode2(directPhoneId, accessToken)
        displayPhone = phoneDetails.displayPhone
        verifiedName = phoneDetails.verifiedName
        const wabaFromRequest = directWabaId?.trim() || ''
        resolvedWabaId = wabaFromRequest || phoneDetails.wabaId || ''
      } else {
        throw new Error('Phone Number ID obrigatório no modo Embedded Signup.')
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
          status: 'connected',
          connected_at: new Date().toISOString(),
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

    if (secretsError) throw new Error(`Falha ao salvar credenciais: ${secretsError.message}`)

    if (code) {
      // Tenta habilitar Coexistence (número continua funcionando no app)
      // Não bloqueia o fluxo em caso de falha
      await tryEnableCoexistence(resolvedPhoneNumberId, accessToken)
    }

    console.log(`[META] Conectado: ${displayPhone} → user ${user.id}`)

    return new Response(
      JSON.stringify({
        success: true,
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
