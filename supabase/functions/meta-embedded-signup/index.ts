// Swiftwapdrive - Conecta WhatsApp Business pelo número de telefone
// O cliente informa apenas o número — o sistema busca o Phone Number ID

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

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

// Busca todas as WABAs do portfólio e encontra o número informado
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

  // Busca as WABAs associadas ao token
  const wabaRes = await fetch(
    `https://graph.facebook.com/v21.0/me/businesses?fields=id,name&access_token=${accessToken}`,
  )

  if (!wabaRes.ok) {
    console.error('[META] Falha ao buscar businesses:', await wabaRes.text())
    throw new Error('Token de acesso inválido ou expirado. Contate o suporte.')
  }

  const wabaData = await wabaRes.json()
  const businesses = wabaData?.data || []

  console.log(`[META] Encontrados ${businesses.length} businesses`)

  for (const business of businesses) {
    // Busca WABAs do business
    const accountsRes = await fetch(
      `https://graph.facebook.com/v21.0/${business.id}/owned_whatsapp_business_accounts` +
        `?fields=id,name&access_token=${accessToken}`,
    )

    if (!accountsRes.ok) continue
    const accountsData = await accountsRes.json()
    const accounts = accountsData?.data || []

    for (const account of accounts) {
      // Busca números da WABA
      const numbersRes = await fetch(
        `https://graph.facebook.com/v21.0/${account.id}/phone_numbers` +
          `?fields=id,display_phone_number,verified_name,quality_rating,status` +
          `&access_token=${accessToken}`,
      )

      if (!numbersRes.ok) continue
      const numbersData = await numbersRes.json()
      const numbers = numbersData?.data || []

      for (const num of numbers) {
        const normalizedNum = normalizePhone(num.display_phone_number || '')
        // Compara os últimos 8 dígitos para ser mais flexível com prefixos
        if (
          normalizedNum === normalizedInput ||
          normalizedNum.endsWith(normalizedInput.slice(-8)) ||
          normalizedInput.endsWith(normalizedNum.slice(-8))
        ) {
          return {
            phoneNumberId: num.id,
            wabaId: account.id,
            displayPhone: num.display_phone_number,
            verifiedName: num.verified_name || 'WhatsApp Business',
          }
        }
      }
    }
  }

  // Tenta buscar diretamente na WABA conhecida (fallback)
  const knownWabaId = Deno.env.get('META_WABA_ID') || ''
  if (knownWabaId) {
    const directRes = await fetch(
      `https://graph.facebook.com/v21.0/${knownWabaId}/phone_numbers` +
        `?fields=id,display_phone_number,verified_name,quality_rating,status` +
        `&access_token=${accessToken}`,
    )

    if (directRes.ok) {
      const directData = await directRes.json()
      const numbers = directData?.data || []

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
    }
  }

  return null
}

Deno.serve(async (req) => {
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

      const longRes = await fetch(
        `https://graph.facebook.com/v21.0/oauth/access_token?` +
          `grant_type=fb_exchange_token&client_id=${META_APP_ID}` +
          `&client_secret=${META_APP_SECRET}&fb_exchange_token=${userToken}`,
      )
      const longData = await longRes.json()
      accessToken = longData.access_token || userToken

      if (directPhoneId) {
        resolvedPhoneNumberId = directPhoneId
        resolvedWabaId = directWabaId || ''
        const phoneRes = await fetch(
          `https://graph.facebook.com/v21.0/${directPhoneId}` +
            `?fields=display_phone_number,verified_name`,
          { headers: { Authorization: `Bearer ${accessToken}` } },
        )
        const phoneData = phoneRes.ok ? await phoneRes.json() : {}
        displayPhone = phoneData.display_phone_number || directPhoneId
        verifiedName = phoneData.verified_name || 'WhatsApp Business'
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

    // Salva conexão no banco
    const { error: upsertError } = await supabase.from('whatsapp_connections').upsert(
      {
        user_id: user.id,
        label: `${verifiedName} (${displayPhone})`,
        phone_number_id: resolvedPhoneNumberId,
        meta_phone_number_id: resolvedPhoneNumberId,
        meta_waba_id: resolvedWabaId || null,
        meta_access_token: accessToken,
        provider: 'meta',
        status: 'connected',
        connected_at: new Date().toISOString(),
        twilio_whatsapp_number: null,
        twilio_subaccount_sid: null,
        twilio_subaccount_auth_token: null,
        twilio_account_sid: null,
        twilio_auth_token: null,
      },
      { onConflict: 'user_id,phone_number_id' },
    )

    if (upsertError) throw new Error(`Falha ao salvar: ${upsertError.message}`)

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
