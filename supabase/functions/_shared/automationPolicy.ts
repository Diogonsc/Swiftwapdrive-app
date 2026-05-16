import { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

type AutomationPolicy =
  | { allowed: true }
  | {
      allowed: false
      layer: string
      reason: string
    }

export function normalizeWaId(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\D/g, '')
}

export async function assertAutomationAllowed(
  supabase: SupabaseClient,
  ctx: {
    userId: string
    connectionId: string | null
    senderPhone: string | null
  },
): Promise<AutomationPolicy> {
  try {
    const { data, error } = await supabase.rpc('check_media_automation_allowed', {
      p_user_id: ctx.userId,
      p_connection_id: ctx.connectionId,
      p_sender_phone: ctx.senderPhone ?? '',
    })

    if (error) {
      console.error('[automationPolicy] RPC error:', error)
      if (Deno.env.get('AUTOMATION_FAIL_OPEN') === 'true') {
        return { allowed: true }
      }
      return {
        allowed: false,
        layer: 'system',
        reason: 'Falha ao verificar política de automação',
      }
    }

    if (data?.allowed === true) {
      return { allowed: true }
    }

    return {
      allowed: false,
      layer: data?.layer ?? 'unknown',
      reason: data?.reason ?? 'Automação não permitida',
    }
  } catch (err) {
    console.error('[automationPolicy] Unexpected error:', err)
    if (Deno.env.get('AUTOMATION_FAIL_OPEN') === 'true') {
      return { allowed: true }
    }
    return {
      allowed: false,
      layer: 'system',
      reason: 'Erro inesperado na verificação de política',
    }
  }
}

export async function logAutomationSkip(
  supabase: SupabaseClient,
  ctx: {
    userId: string
    connectionId: string | null
    senderPhone: string | null
    senderName: string | null
    whatsappMessageId: string | null
    metaPhoneNumberId: string | null
    policy: AutomationPolicy
  },
): Promise<void> {
  if (ctx.policy.allowed) {
    return
  }

  const { layer, reason } = ctx.policy

  await supabase.from('sync_logs').insert({
    user_id: ctx.userId,
    media_file_id: null,
    action: 'automation_skipped',
    status: 'completed',
    message: reason,
    metadata: {
      layer,
      reason,
      sender_phone: ctx.senderPhone,
      sender_name: ctx.senderName,
      whatsapp_message_id: ctx.whatsappMessageId,
      whatsapp_connection_id: ctx.connectionId,
      meta_phone_number_id: ctx.metaPhoneNumberId,
    },
    source: 'whatsapp-webhook',
  })
}
