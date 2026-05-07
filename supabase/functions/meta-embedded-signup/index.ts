import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const META_APP_ID = Deno.env.get('META_APP_ID')!
const META_APP_SECRET = Deno.env.get('META_APP_SECRET')!
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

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

    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Não autorizado' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(authHeader.replace('Bearer ', ''))

    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Sessão inválida' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const body = await req.json()
    const { code, phoneNumberId, wabaId } = body as {
      code?: string
      phoneNumberId?: string
      wabaId?: string
    }

    if (!code) {
      return new Response(JSON.stringify({ error: 'Código de autorização obrigatório' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const tokenRes = await fetch(
      `https://graph.facebook.com/v21.0/oauth/access_token?client_id=${META_APP_ID}&client_secret=${META_APP_SECRET}&code=${code}`,
    )

    if (!tokenRes.ok) {
      const err = await tokenRes.json().catch(() => ({}))
      throw new Error(`Falha ao trocar código por token: ${err.error?.message || tokenRes.status}`)
    }

    const tokenData = await tokenRes.json()
    const userAccessToken = tokenData.access_token

    const longTokenRes = await fetch(
      `https://graph.facebook.com/v21.0/oauth/access_token?grant_type=fb_exchange_token&client_id=${META_APP_ID}&client_secret=${META_APP_SECRET}&fb_exchange_token=${userAccessToken}`,
    )

    const longTokenData = await longTokenRes.json()
    const longLivedToken = longTokenData.access_token || userAccessToken

    let phoneNumberData: Record<string, unknown> = {}
    let resolvedPhoneNumberId = phoneNumberId

    if (resolvedPhoneNumberId) {
      const phoneRes = await fetch(
        `https://graph.facebook.com/v21.0/${resolvedPhoneNumberId}?fields=display_phone_number,verified_name,quality_rating,status`,
        { headers: { Authorization: `Bearer ${longLivedToken}` } },
      )
      if (phoneRes.ok) {
        phoneNumberData = await phoneRes.json()
      }
    } else if (wabaId) {
      const wabaRes = await fetch(
        `https://graph.facebook.com/v21.0/${wabaId}/phone_numbers?fields=display_phone_number,verified_name,quality_rating,status,id`,
        { headers: { Authorization: `Bearer ${longLivedToken}` } },
      )
      if (wabaRes.ok) {
        const wabaData = await wabaRes.json()
        const firstNumber = wabaData?.data?.[0]
        if (firstNumber) {
          resolvedPhoneNumberId = firstNumber.id
          phoneNumberData = firstNumber
        }
      }
    }

    if (!resolvedPhoneNumberId) {
      throw new Error('Não foi possível identificar o número de telefone. Tente novamente.')
    }

    const displayPhone = (phoneNumberData.display_phone_number as string) || resolvedPhoneNumberId
    const verifiedName = (phoneNumberData.verified_name as string) || 'WhatsApp Business'

    const { error: upsertError } = await supabase
      .from('whatsapp_connections')
      .upsert(
        {
          user_id: user.id,
          label: `${verifiedName} (${displayPhone})`,
          phone_number_id: resolvedPhoneNumberId,
          meta_phone_number_id: resolvedPhoneNumberId,
          meta_waba_id: wabaId || null,
          meta_access_token: longLivedToken,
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

    if (upsertError) {
      throw new Error(`Falha ao salvar conexão: ${upsertError.message}`)
    }

    console.log(`[EMBEDDED SIGNUP] Conectado: ${displayPhone} para user ${user.id}`)

    return new Response(
      JSON.stringify({
        success: true,
        display_phone_number: displayPhone,
        verified_name: verifiedName,
        phone_number_id: resolvedPhoneNumberId,
        waba_id: wabaId,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    )
  } catch (err) {
    console.error('[EMBEDDED SIGNUP] Erro:', err)
    return new Response(
      JSON.stringify({
        success: false,
        error: (err as Error).message || 'Erro interno ao conectar WhatsApp',
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    )
  }
})
