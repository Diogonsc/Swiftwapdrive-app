// supabase/functions/whatsapp-webhook/index.ts
// Swiftwapdrive - Webhook Meta Cloud API WhatsApp

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { assertAutomationAllowed, logAutomationSkip } from '../_shared/automationPolicy.ts'
import { getCorsHeaders } from '../_shared/cors.ts'
import { readHistoryResult } from '../_shared/coexistence.ts'
import { invokeProcessMedia } from '../_shared/invokeProcessMedia.ts'
import { extensionFromMime } from '../_shared/mediaExtension.ts'

async function validateMetaSignature(
  rawBody: string,
  signature: string,
  appSecret: string,
): Promise<boolean> {
  if (!signature?.startsWith('sha256=')) return false

  const expectedSig = signature.replace('sha256=', '')
  const encoder = new TextEncoder()

  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(appSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )

  const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody))
  const computed = Array.from(new Uint8Array(sigBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')

  return computed === expectedSig
}

function getFileType(mime: string): 'image' | 'video' | 'audio' | 'document' {
  if (mime.startsWith('image/')) return 'image'
  if (mime.startsWith('video/')) return 'video'
  if (mime.startsWith('audio/')) return 'audio'
  return 'document'
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req)
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  if (req.method === 'GET') {
    const url = new URL(req.url)
    const mode = url.searchParams.get('hub.mode')
    const token = url.searchParams.get('hub.verify_token')
    const challenge = url.searchParams.get('hub.challenge')

    const verifyToken = Deno.env.get('META_WEBHOOK_VERIFY_TOKEN')

    if (mode === 'subscribe' && token === verifyToken) {
      console.log('[WEBHOOK] Verificação Meta OK')
      return new Response(challenge, { status: 200 })
    }

    console.error('[WEBHOOK] Verificação Meta falhou')
    return new Response('Forbidden', { status: 403 })
  }

  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }

  const rawBody = await req.text()

  const signature = req.headers.get('x-hub-signature-256') || ''
  const appSecret = Deno.env.get('META_APP_SECRET')
  if (!appSecret) {
    console.error('[WEBHOOK] META_APP_SECRET não configurado — rejeitando request')
    return new Response('Forbidden', { status: 403 })
  }
  const isValid = await validateMetaSignature(rawBody, signature, appSecret)
  if (!isValid) {
    console.error('[WEBHOOK] Assinatura Meta inválida')
    return new Response('Forbidden', { status: 403 })
  }

  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(rawBody)
  } catch {
    return new Response('Bad Request', { status: 400 })
  }

  const entries = Array.isArray(payload.entry)
    ? (payload.entry as Record<string, unknown>[])
    : []

  for (const entry of entries) {
    const changes = Array.isArray(entry.changes)
      ? (entry.changes as Record<string, unknown>[])
      : []

    for (const change of changes) {
      const value = change.value as Record<string, unknown> | undefined
      if (!value) continue
      if (change.field === 'account_update' && ['PARTNER_REMOVED', 'ACCOUNT_OFFBOARDED'].includes(String(value.event))) {
        const info = value.waba_info as Record<string, unknown> | undefined
        const wabaId = (info?.waba_id || entry.id) as string | undefined
        if (wabaId) {
          const { error } = await supabase.from('whatsapp_connections').update({ status: 'disconnected' }).eq('meta_waba_id', wabaId).in('status', ['connected', 'pending'])
          if (error) return new Response('Temporary error', { status: 500 })
        }
        continue
      }
      if (change.field === 'history') {
        const meta = value.metadata as Record<string, unknown> | undefined
        const phoneId = meta?.phone_number_id as string | undefined
        const historyOutcome = readHistoryResult(value)
        if (phoneId && historyOutcome) {
          const { data: connection, error: findError } = await supabase.from('whatsapp_connections').select('id').eq('meta_phone_number_id', phoneId).in('status', ['pending', 'connected']).maybeSingle()
          if (findError) return new Response('Temporary error', { status: 500 })
          if (connection) {
            const historyResult = historyOutcome.result
            const { data: setup, error } = await supabase.from('whatsapp_coexistence_setup')
              .update({ history_result: historyResult, history_progress: historyOutcome.progress, error_code: historyOutcome.errorCode, updated_at: new Date().toISOString() })
              .eq('connection_id', connection.id).eq('history_result', 'waiting').select('contacts_state, history_state').maybeSingle()
            if (error) return new Response('Temporary error', { status: 500 })
            if (historyResult === 'failed' && setup) {
              const { error: statusError } = await supabase.from('whatsapp_connections').update({ status: 'error' }).eq('id', connection.id).eq('status', 'pending')
              if (statusError) return new Response('Temporary error', { status: 500 })
            } else {
              const { data: state, error: stateError } = await supabase.from('whatsapp_coexistence_setup').select('contacts_state, history_state, history_result').eq('connection_id', connection.id).maybeSingle()
              if (stateError) return new Response('Temporary error', { status: 500 })
              if (state && ['complete', 'declined'].includes(state.history_result) && state.contacts_state === 'accepted' && state.history_state === 'accepted') {
                const { error: statusError } = await supabase.from('whatsapp_connections').update({ status: 'connected', connected_at: new Date().toISOString() }).eq('id', connection.id).eq('status', 'pending')
                if (statusError) return new Response('Temporary error', { status: 500 })
              }
            }
          }
        }
        continue
      }
      // SwiftWapDrive does not keep chat history or outgoing messages.
      // Etapa 3 exception (opt-in): last-inbound timestamp per contact,
      // metadata only, to respect Meta's 24h window for reminders.
      if (change.field !== 'messages') continue

      const messages = Array.isArray(value.messages)
        ? (value.messages as Record<string, unknown>[])
        : []
      const metadata = value.metadata as Record<string, unknown> | undefined
      const phoneNumberId = metadata?.phone_number_id as string | undefined
      const contacts = Array.isArray(value.contacts)
        ? (value.contacts as Record<string, unknown>[])
        : []

      if (!messages.length || !phoneNumberId) continue

      const { data: activeConnection } = await supabase
        .from('whatsapp_connections')
        .select('id, user_id, meta_phone_number_id')
        .eq('meta_phone_number_id', phoneNumberId)
        .in('status', ['connected', 'pending'])
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle()

      if (!activeConnection) {
        console.error(`[WEBHOOK] Nenhuma conexão para phone_number_id: ${phoneNumberId}`)
        continue
      }

      // Etapa 3: registra última entrada (qualquer tipo, incl. texto)
      // só com missing_docs_enabled ligada. Falha aqui nunca bloqueia
      // o salvamento de mídia.
      try {
        const { data: etapa3Settings } = await supabase
          .from('user_settings')
          .select('missing_docs_enabled')
          .eq('user_id', activeConnection.user_id)
          .maybeSingle()
        if (etapa3Settings?.missing_docs_enabled) {
          const activityByPhone = new Map<string, string>()
          for (const message of messages) {
            const from = String(message.from ?? '').replace(/\D/g, '')
            if (from.length < 8 || from.length > 15) continue
            const tsSeconds = Number(message.timestamp)
            const inboundAt = Number.isFinite(tsSeconds) && tsSeconds > 0
              ? new Date(tsSeconds * 1000).toISOString()
              : new Date().toISOString()
            const previous = activityByPhone.get(from)
            if (!previous || inboundAt > previous) activityByPhone.set(from, inboundAt)
          }
          for (const [phone, inboundAt] of activityByPhone) {
            await supabase.from('whatsapp_contact_activity').upsert({
              user_id: activeConnection.user_id,
              sender_phone_normalized: phone,
              last_inbound_at: inboundAt,
            }, { onConflict: 'user_id,sender_phone_normalized' })
          }
        }
      } catch (err) {
        console.warn('[WEBHOOK] whatsapp_contact_activity:', (err as Error).name)
      }

      for (const message of messages) {
        const messageId = message.id as string
        const from = message.from as string
        const timestamp = new Date().toISOString()

        const contact = contacts.find((c: Record<string, unknown>) => c.wa_id === from) as
          | Record<string, unknown>
          | undefined
        const profileName = (contact?.profile as Record<string, unknown>)?.name as string || from

        const messageType = message.type as string
        if (!['image', 'video', 'audio', 'document', 'sticker'].includes(messageType)) continue

        const mediaData = message[messageType] as Record<string, unknown>
        if (!mediaData?.id) continue

        const metaMediaId = mediaData.id as string
        const mimeType = (mediaData.mime_type as string) || 'application/octet-stream'
        const fileType = getFileType(mimeType)
        const extension = extensionFromMime(mimeType) || 'bin'
        const filename = (mediaData.filename as string) ||
          `${fileType}_${messageId}.${extension}`

        const { data: exists } = await supabase
          .from('media_files')
          .select('id')
          .eq('whatsapp_message_id', messageId)
          .maybeSingle()

        if (exists) continue

        const gate = await assertAutomationAllowed(supabase, {
          userId: activeConnection.user_id,
          connectionId: activeConnection.id,
          senderPhone: from,
        })

        if (!gate.allowed) {
          if (gate.layer === 'system') {
            await supabase.from('sync_logs').insert({
              user_id: activeConnection.user_id,
              media_file_id: null,
              action: 'automation_policy_check_failed',
              status: 'completed',
              message: gate.reason,
              metadata: {
                layer: gate.layer,
                reason: gate.reason,
                sender_phone: from,
                sender_name: profileName,
                whatsapp_message_id: messageId,
                whatsapp_connection_id: activeConnection.id,
                meta_phone_number_id: phoneNumberId,
              },
              source: 'whatsapp-webhook',
            })
          } else {
            await logAutomationSkip(supabase, {
              userId: activeConnection.user_id,
              connectionId: activeConnection.id,
              senderPhone: from,
              senderName: profileName,
              whatsappMessageId: messageId,
              metaPhoneNumberId: phoneNumberId ?? null,
              policy: gate,
            })
            continue
          }
        }

        const { data: mediaFile } = await supabase
          .from('media_files')
          .insert({
            user_id: activeConnection.user_id,
            whatsapp_connection_id: activeConnection.id,
            whatsapp_media_id: metaMediaId,
            whatsapp_message_id: messageId,
            sender_phone: from,
            sender_name: profileName,
            file_name: filename,
            file_type: fileType,
            mime_type: mimeType,
            status: 'pending',
            received_at: timestamp,
          })
          .select()
          .single()

        if (!mediaFile) continue

        try {
          const response = await invokeProcessMedia(
            Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, mediaFile.id,
          )
          if (!response.ok) {
            console.error('[WEBHOOK] Processador recusou a solicitação:', response.status)
            const message = 'Não foi possível iniciar o processamento. Tente reprocessar o arquivo.'
            await supabase.from('media_files').update({ status: 'failed', error_message: message })
              .eq('id', mediaFile.id).eq('status', 'pending')
            await supabase.from('sync_logs').insert({
              user_id: activeConnection.user_id, media_file_id: mediaFile.id,
              action: 'process_dispatch_failed', status: 'failed', message,
              metadata: { http_status: response.status }, source: 'whatsapp-webhook',
            })
          }
        } catch (err) {
          // A network timeout may occur after processing started: don't automatically retry it.
          console.error('[WEBHOOK] Falha de comunicação com processador:', (err as Error).name)
          await supabase.from('sync_logs').insert({
            user_id: activeConnection.user_id, media_file_id: mediaFile.id,
            action: 'process_dispatch_uncertain', status: 'failed',
            message: 'Não foi possível confirmar o início do processamento.', source: 'whatsapp-webhook',
          })
        }
      }
    }
  }

  return new Response(JSON.stringify({ status: 'ok' }), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
})
