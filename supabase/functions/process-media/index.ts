import { uploadToGoogleDrive } from '../_shared/googleDriveUpload.ts';
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import Stripe from 'https://esm.sh/stripe@14.21.0?target=deno'
import { assertAutomationAllowed } from '../_shared/automationPolicy.ts'
import { getCorsHeaders } from '../_shared/cors.ts'
import { extensionFromMime } from '../_shared/mediaExtension.ts'
import { isCachedFolderUsable } from '../_shared/organizer.ts'
import { dispatchPushEvent } from '../_shared/pushDispatch.ts'

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TOKEN_EXPIRY_BUFFER_MS = 2 * 60 * 1000;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

type SyncFileType = "image" | "video" | "audio" | "document";

function normalizeFolder(path: string | null | undefined): string {
  const cleaned = (path || "/SwiftWapDrive").trim().replace(/\/+/g, "/");
  return cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
}

function folderNameByType(type: string): string {
  const map: Record<string, string> = {
    image: "Imagens",
    video: "Videos",
    audio: "Audios",
    document: "Documentos",
  };
  return map[type] || "Outros";
}

function buildFolderPath(
  baseFolder: string,
  fileType: SyncFileType,
  receivedAt: string,
  folderStructure: string,
  senderIdentifier: string,
): string {
  const date = new Date(receivedAt || Date.now());
  const yyyy = date.getUTCFullYear().toString();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const typeFolder = folderNameByType(fileType);

  const structures: Record<string, string[]> = {
    sender_date_type: [senderIdentifier, yyyy, `${mm}-${dd}`, typeFolder],
    date_type: [yyyy, `${mm}-${dd}`, senderIdentifier, typeFolder],
    type_date: [typeFolder, yyyy, `${mm}-${dd}`, senderIdentifier],
    type: [senderIdentifier, typeFolder],
    date: [yyyy, `${mm}-${dd}`, senderIdentifier],
  };

  const parts = structures[folderStructure] || structures.sender_date_type;
  const root = normalizeFolder(baseFolder).replace(/\/$/, "");
  return `${root}/${parts.join("/")}`;
}

async function refreshGoogleAccessToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string,
): Promise<{ access_token: string; expires_in: number }> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    console.error("[REFRESH ERROR]", err);
    throw new Error("Falha ao renovar token do Google. Reconecte o Google Drive.");
  }

  return res.json();
}

async function resolveMetaCredentials(media: Record<string, unknown>): Promise<{
  accessToken: string
}> {
  const whatsappConnectionId = media.whatsapp_connection_id as string | null

  if (whatsappConnectionId) {
    const { data: connection, error: connectionError } = await supabase
      .from('whatsapp_connections').select('id')
      .eq('id', whatsappConnectionId).eq('user_id', media.user_id as string).maybeSingle()
    if (connectionError || !connection) throw new Error('A conexão WhatsApp não pertence ao dono do arquivo.')
    const { data } = await supabase
      .from('whatsapp_connection_secrets')
      .select('meta_access_token')
      .eq('connection_id', whatsappConnectionId)
      .maybeSingle()

    if (data?.meta_access_token) {
      return { accessToken: data.meta_access_token as string }
    }
    throw new Error('Token de acesso Meta não encontrado. Reconecte o WhatsApp.')
  }

  const accessToken = Deno.env.get('META_ACCESS_TOKEN')
  if (accessToken) return { accessToken }

  throw new Error('Token de acesso Meta não encontrado. Reconecte o WhatsApp.')
}

async function downloadMetaMedia(
  mediaId: string,
  accessToken: string,
): Promise<{ buffer: ArrayBuffer; contentType: string }> {
  const metaRes = await fetch(
    `https://graph.facebook.com/v21.0/${mediaId}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  )

  if (!metaRes.ok) {
    throw new Error(`Falha ao obter URL da mídia Meta: HTTP ${metaRes.status}`)
  }

  const metaData = await metaRes.json()
  const mediaUrl = metaData?.url

  if (!mediaUrl) {
    throw new Error('URL da mídia não encontrada na resposta da Meta')
  }

  const downloadRes = await fetch(mediaUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })

  if (!downloadRes.ok) {
    throw new Error(`Falha ao baixar mídia da Meta: HTTP ${downloadRes.status}`)
  }

  const buffer = await downloadRes.arrayBuffer()
  const contentType = downloadRes.headers.get('content-type') || 'application/octet-stream'
  return { buffer, contentType }
}

async function findDriveFolder(
  token: string,
  folderName: string,
  parentId: string,
): Promise<string | null> {
  const escapedName = folderName.replace(/'/g, "\\'");
  const query = `name='${escapedName}' and mimeType='application/vnd.google-apps.folder' and '${parentId}' in parents and trashed=false`;
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name)&pageSize=1`,
    { headers: { Authorization: `Bearer ${token}` } },
  );

  if (!listRes.ok) return null;
  const listJson = await listRes.json();
  return listJson?.files?.[0]?.id ?? null;
}

async function ensureDriveFolder(
  token: string,
  folderName: string,
  parentId: string,
): Promise<string> {
  // 1. Busca pasta existente
  const existing = await findDriveFolder(token, folderName, parentId);
  if (existing) return existing;

  // 2. Delay aleatório pequeno para reduzir colisões em processamento paralelo
  await new Promise(r => setTimeout(r, Math.floor(Math.random() * 300) + 100));

  // 3. Busca novamente após delay (outra instância pode ter criado)
  const existingAfterDelay = await findDriveFolder(token, folderName, parentId);
  if (existingAfterDelay) return existingAfterDelay;

  // 4. Tenta criar
  const createRes = await fetch(
    "https://www.googleapis.com/drive/v3/files?fields=id",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: "application/vnd.google-apps.folder",
        parents: [parentId],
      }),
    },
  );

  const createJson = await createRes.json();

  // 5. Se criação falhou por conflito (outra instância criou antes), busca novamente
  if (!createRes.ok) {
    if (createRes.status === 409 || createRes.status === 403) {
      const retryFind = await findDriveFolder(token, folderName, parentId);
      if (retryFind) return retryFind;
    }
    throw new Error(`Erro ao criar pasta no Google Drive: ${createJson?.error?.message || createRes.status}`);
  }

  if (!createJson?.id) {
    // Ultimo fallback: busca a pasta que pode ter sido criada
    const lastFind = await findDriveFolder(token, folderName, parentId);
    if (lastFind) return lastFind;
    throw new Error("Erro ao criar pasta no Google Drive: ID não retornado");
  }

  return createJson.id as string;
}

async function resolveDriveRootId(token: string): Promise<string> {
  const res = await fetch("https://www.googleapis.com/drive/v3/files/root?fields=id", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Erro ao resolver raiz do Drive: HTTP ${res.status}`);
  const json = await res.json();
  if (!json?.id) throw new Error("Raiz do Drive sem ID");
  return json.id as string;
}

/**
 * Cache de pasta não é verdade: a árvore cacheada pode ter ido para a
 * lixeira ou ser duplicata antiga, e upload para pasta na lixeira é
 * aceito pela API mas fica invisível no Drive (bug 2026-12-19, 4 arquivos
 * "sumidos"). Valida existência/lixeira/nome/pai antes de reutilizar.
 * Erro transitório (5xx/401/403) aborta em vez de recriar duplicada.
 */
async function validateCachedFolder(
  token: string,
  folderId: string,
  expectedName: string,
  expectedParentId: string,
): Promise<boolean> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType,trashed,parents`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`Erro ao validar pasta cacheada no Drive: HTTP ${res.status}`);
  const metadata = await res.json();
  return isCachedFolderUsable(metadata, expectedName, expectedParentId);
}

async function ensureDrivePath(
  token: string,
  fullPath: string,
  userId: string,
  googleAccountId: string,
  basePath: string,
): Promise<{ folderId: string; rootFolderId: string | null }> {
  const parts = fullPath
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);
  const normalizedBase = normalizeFolder(basePath).replace(/\/$/, "");

  let parentId = "root";
  let currentPath = "";
  let rootFolderId: string | null = null;

  for (const part of parts) {
    currentPath = currentPath ? `${currentPath}/${part}` : `/${part}`;

    // Cache só vale depois de validar no Drive; órfão é removido e o
    // nível é buscado por nome (trashed=false) ou recriado.
    const cached = await getCachedFolderId(userId, googleAccountId, currentPath);
    if (cached) {
      const expectedParentId = parentId === "root" ? await resolveDriveRootId(token) : parentId;
      if (await validateCachedFolder(token, cached, part, expectedParentId)) {
        parentId = cached;
        if (currentPath === normalizedBase) rootFolderId = parentId;
        continue;
      }
      console.warn(`[DRIVE] Cache órfão removido: ${currentPath}`);
      await deleteCachedFolderId(userId, googleAccountId, currentPath);
    }

    // Não está no cache (ou era órfão) — busca por nome/cria e salva
    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        parentId = await ensureDriveFolder(token, part, parentId);
        lastError = null;
        break;
      } catch (err) {
        lastError = err as Error;
        console.warn(`[DRIVE] Tentativa ${attempt + 1} falhou para "${part}":`, err);
        await new Promise(r => setTimeout(r, (attempt + 1) * 500));
      }
    }
    if (lastError) throw lastError;

    // Salva este nível no cache
    await cacheFolderId(userId, googleAccountId, currentPath, parentId);
    if (currentPath === normalizedBase) rootFolderId = parentId;
  }

  return { folderId: parentId, rootFolderId };
}

async function acquireUserLock(userId: string): Promise<void> {
  // Converte userId (UUID) para um número inteiro para o advisory lock
  const lockKey = Math.abs(
    userId.split('-').join('').slice(0, 8).split('').reduce((acc, c) => {
      return ((acc << 5) - acc + c.charCodeAt(0)) | 0
    }, 0)
  )
  await supabase.rpc('pg_advisory_lock', { lock_key: lockKey })
}

async function releaseUserLock(userId: string): Promise<void> {
  const lockKey = Math.abs(
    userId.split('-').join('').slice(0, 8).split('').reduce((acc, c) => {
      return ((acc << 5) - acc + c.charCodeAt(0)) | 0
    }, 0)
  )
  await supabase.rpc('pg_advisory_unlock', { lock_key: lockKey })
}

// Busca ID de pasta no cache do banco
async function getCachedFolderId(
  userId: string,
  googleAccountId: string,
  folderPath: string,
): Promise<string | null> {
  const { data } = await supabase
    .from('drive_folder_cache')
    .select('folder_id')
    .eq('user_id', userId)
    .eq('google_account_id', googleAccountId)
    .eq('folder_path', folderPath)
    .maybeSingle()
  return data?.folder_id ?? null
}

// Salva ID de pasta no cache do banco
async function cacheFolderId(
  userId: string,
  googleAccountId: string,
  folderPath: string,
  folderId: string,
): Promise<void> {
  await supabase
    .from('drive_folder_cache')
    .upsert({
      user_id: userId,
      google_account_id: googleAccountId,
      folder_path: folderPath,
      folder_id: folderId,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,google_account_id,folder_path' })
    .select()
}

// Remove entrada órfã do cache (pasta na lixeira, duplicada ou de outra árvore)
async function deleteCachedFolderId(
  userId: string,
  googleAccountId: string,
  folderPath: string,
): Promise<void> {
  await supabase
    .from('drive_folder_cache')
    .delete()
    .eq('user_id', userId)
    .eq('google_account_id', googleAccountId)
    .eq('folder_path', folderPath)
}

function buildFileName(params: {
  fileType: string
  receivedAt: string
  senderName: string | null | undefined
  senderPhone: string | null | undefined
  originalFileName: string | null | undefined
  mimeType: string | null | undefined
}): string {
  const { fileType, receivedAt, senderName, senderPhone, originalFileName, mimeType } = params

  // 1. Data de recebimento em ISO 8601
  const date = new Date(receivedAt)
  const datePart = date.toISOString().slice(0, 10) // YYYY-MM-DD

  // 2. Remetente: nome com fallback para telefone, fallback para Unknown
  let senderPart = 'Unknown'
  if (senderName && senderName.trim().length > 0) {
    senderPart = senderName
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // remove acentos
      .replace(/[^a-zA-Z0-9\s-]/g, '') // remove caracteres especiais
      .trim()
      .replace(/\s+/g, '-')            // espaços → hífens
  } else if (senderPhone && senderPhone.trim().length > 0) {
    senderPart = senderPhone.trim().replace(/\D/g, '') // só dígitos
  }

  // 3. Extensão: extrair do nome original ou inferir do tipo
  const extensionMap: Record<string, string> = {
    image: '.jpg',
    video: '.mp4',
    audio: '.bin',
    document: '.bin',
  }
  const mimeExtension = extensionFromMime(mimeType)
  let extension = mimeExtension ? `.${mimeExtension}` : (extensionMap[fileType] ?? '.bin')
  if (originalFileName) {
    const dotIndex = originalFileName.lastIndexOf('.')
    if (dotIndex !== -1 && dotIndex < originalFileName.length - 1) {
      const ext = originalFileName.slice(dotIndex).toLowerCase()
      // Aceitar extensão original apenas se for legível (não wamid)
      if (ext.length <= 5 && !originalFileName.includes('wamid')) {
        extension = ext
      }
    }
  }

  // 4. Tipo normalizado
  const typePart = fileType || 'file'

  return `${typePart}_${datePart}_${senderPart}${extension}`
}


async function reserveDriveFileId(token: string, mediaId: string, accountId: string | null): Promise<string> {
  const { data: existing, error: readError } = await supabase.from("media_upload_attempts")
    .select("drive_file_id, drive_account_id").eq("media_file_id", mediaId).maybeSingle();
  if (readError) throw readError;
  if (existing?.drive_file_id) {
    if (existing.drive_account_id !== accountId) throw new Error("A conta do Drive mudou após o início do envio; suporte necessário");
    return existing.drive_file_id;
  }
  const response = await fetch("https://www.googleapis.com/drive/v3/files/generateIds?count=1&space=drive", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`Não foi possível reservar identificador no Google Drive (${response.status})`);
  const result = await response.json();
  const fileId = result.ids?.[0];
  if (typeof fileId !== "string" || !fileId) throw new Error("O Google Drive não retornou um identificador válido");
  const { error: insertError } = await supabase.from("media_upload_attempts")
    .upsert({ media_file_id: mediaId }, { onConflict: "media_file_id", ignoreDuplicates: true });
  if (insertError) throw insertError;
  const { data: reserved, error: updateError } = await supabase.from("media_upload_attempts")
    .update({ drive_file_id: fileId, drive_account_id: accountId })
    .eq("media_file_id", mediaId).is("drive_file_id", null)
    .select("drive_file_id").maybeSingle();
  if (updateError) throw updateError;
  if (reserved?.drive_file_id) return reserved.drive_file_id;
  const { data: winner, error: winnerError } = await supabase.from("media_upload_attempts")
    .select("drive_file_id, drive_account_id").eq("media_file_id", mediaId).single();
  if (winnerError) throw winnerError;
  if (!winner?.drive_file_id || winner.drive_account_id !== accountId) throw new Error("Não foi possível confirmar a reserva do arquivo");
  return winner.drive_file_id;
}

async function resolveGoogleAccount(media: Record<string, unknown>) {
  const userId = media.user_id as string;
  const whatsappConnectionId = media.whatsapp_connection_id as string | null;
  const fileType = media.file_type as SyncFileType;
  const explicitGoogleAccountId = media.google_drive_account_id as string | null;

  if (explicitGoogleAccountId) {
    const { data } = await supabase
      .from("google_drive_accounts")
      .select("*")
      .eq("id", explicitGoogleAccountId)
      .eq("user_id", userId)
      .maybeSingle();
    if (data) return { source: "multi", row: data };
    throw new Error("A conta Google vinculada não pertence ao dono do arquivo.");
  }

  if (whatsappConnectionId) {
    const { data: typedRule } = await supabase
      .from("media_routing_rules")
      .select("google_drive_account_id")
      .eq("user_id", userId)
      .eq("whatsapp_connection_id", whatsappConnectionId)
      .eq("is_active", true)
      .eq("file_type", fileType)
      .limit(1)
      .maybeSingle();

    const { data: defaultRule } = typedRule
      ? { data: null }
      : await supabase
          .from("media_routing_rules")
          .select("google_drive_account_id")
          .eq("user_id", userId)
          .eq("whatsapp_connection_id", whatsappConnectionId)
          .eq("is_active", true)
          .eq("is_default", true)
          .limit(1)
          .maybeSingle();

    const routedGoogleAccountId =
      (typedRule?.google_drive_account_id as string | null) ||
      (defaultRule?.google_drive_account_id as string | null);

    if (routedGoogleAccountId) {
      const { data } = await supabase
        .from("google_drive_accounts")
        .select("*")
        .eq("id", routedGoogleAccountId)
        .eq("user_id", userId)
        .maybeSingle();
      if (data) return { source: "multi", row: data };
      throw new Error("A conta Google da regra não pertence ao dono do arquivo.");
    }
  }

  const { data: firstConnected } = await supabase
    .from("google_drive_accounts")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "connected")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (firstConnected) return { source: "multi", row: firstConnected };

  const { data: legacyConn } = await supabase
    .from("connections")
    .select("google_access_token, google_refresh_token, google_token_expires_at, google_root_folder")
    .eq("user_id", userId)
    .maybeSingle();

  if (legacyConn) return { source: "legacy", row: legacyConn };
  throw new Error("Google Drive não conectado. Conecte o Google Drive nas configurações.");
}

async function enforcePlanBeforeProcessing(userId: string) {
  const { data: sub } = await supabase
    .from('subscriptions')
    .select('plan, plan_name, monthly_file_limit, files_used_current_month, overage_enabled')
    .eq('user_id', userId)
    .maybeSingle()

  // Sem subscription: cria com plano Profissional como padrão
  if (!sub) return { limit: 200, usedBefore: 0, overageEnabled: true, planName: 'Profissional' }

  // Limite por plano — fallback para o valor do banco ou padrão do plano
  const planLimits: Record<string, number> = {
    starter: 80,
    professional: 200,
    scale: 600,
  }

  const planKey = (sub.plan as string)?.toLowerCase() || 'professional'
  const limit = sub.monthly_file_limit != null
    ? Number(sub.monthly_file_limit)
    : (planLimits[planKey] ?? 200)

  const usedBefore = Number(sub.files_used_current_month ?? 0)
  const planName = sub.plan_name || 'Profissional'

  // overage_enabled respeita o banco — fallback true para manter comportamento atual
  const overageEnabled = sub.overage_enabled ?? true
  return { limit, usedBefore, overageEnabled, planName }
}

async function getOverageSubscriptionItemId(userId: string): Promise<string | null> {
  const { data } = await supabase
    .from('subscriptions')
    .select('overage_subscription_item_id')
    .eq('user_id', userId)
    .maybeSingle()
  return data?.overage_subscription_item_id ?? null
}

async function getStripeCustomerId(userId: string): Promise<string> {
  const { data } = await supabase
    .from('subscriptions')
    .select('stripe_customer_id')
    .eq('user_id', userId)
    .maybeSingle()
  return data?.stripe_customer_id ?? ''
}

async function registerPlanUsage(
  userId: string,
  mediaFileId: string,
  usedBefore: number,
  limit: number | null,
  planName?: string,
) {
  // Incremento atômico via RPC — evita race condition em webhooks paralelos
  await supabase.rpc('increment_files_used', { p_user_id: userId })

  // Se está em excedente, reportar meter event ao Stripe
  if (usedBefore >= (limit ?? Infinity)) {
    try {
      const stripeSecretKey = Deno.env.get('STRIPE_SECRET_KEY')!
      const stripe = new Stripe(stripeSecretKey, { apiVersion: '2024-11-20' })
      await stripe.billing.meterEvents.create({
        event_name: 'arquivos_excedentes',
        payload: {
          value: '1',
          stripe_customer_id: await getStripeCustomerId(userId),
        },
        timestamp: Math.floor(Date.now() / 1000),
      })
    } catch (stripeErr) {
      // Não bloquear o fluxo por falha no reporte — logar e seguir
      console.error('[registerPlanUsage] Falha ao reportar meter event:', stripeErr)
    }
  }

  if (!limit || limit <= 0) return

  const usedAfter = usedBefore + 1

  // Avisos de uso: 80%, 100% (excedente), 150%
  const markers = [
    { ratio: 0.8, label: '80%' },
    { ratio: 1.0, label: '100% — excedente ativado (R$ 0,50/mídia)' },
    { ratio: 1.5, label: '150%' },
  ]

  for (const marker of markers) {
    const checkpoint = Math.ceil(limit * marker.ratio)
    if (usedBefore < checkpoint && usedAfter >= checkpoint) {
      await supabase.from('sync_logs').insert({
        user_id: userId,
        media_file_id: mediaFileId,
        action: 'plan_usage_warning',
        status: 'completed',
        message:
          usedAfter >= limit
            ? `[${planName || 'Plano'}] Mídias inclusas esgotadas (${usedAfter}/${limit}) — excedente: R$ 0,50/mídia`
            : `[${planName || 'Plano'}] Uso atingiu ${marker.label} (${usedAfter}/${limit})`,
        metadata: { used: usedAfter, limit, ratio: marker.ratio },
        source: 'process-media',
      })
    }
  }
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  // ── Auth: verificar JWT e ownership ──────────────────────────────
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const bearer = authHeader.slice(7);
  let isInternalCall = bearer === SUPABASE_SERVICE_ROLE_KEY;
  if (!isInternalCall) {
    const { data: matchesRecoveryKey, error } = await supabase.rpc('is_recovery_service_key', { candidate: bearer });
    isInternalCall = !error && matchesRecoveryKey === true;
  }
  let user: { id: string } | null = null;
  if (!isInternalCall) {
    const userClient = createClient(
      SUPABASE_URL,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const { data: { user: jwtUser }, error: authError } = await userClient.auth.getUser();
    if (authError || !jwtUser) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    user = { id: jwtUser.id };
  }
  // ────────────────────────────────────────────────────────────────

  const startTime = Date.now();
  let mediaFileId: string | null = null;
  let claimed = false;

  try {
    const body = await req.json();
    mediaFileId = body.mediaFileId;
    if (!mediaFileId) throw new Error("mediaFileId é obrigatório");

    // Buscar media validando ownership pelo user autenticado (JWT).
    // Chamadas internas (webhook / reprocess-media com service role) seguem sem filtro de user_id.
    let mediaQuery = supabase
      .from("media_files")
      .select("*")
      .eq("id", mediaFileId);
    if (user) mediaQuery = mediaQuery.eq("user_id", user.id);
    const { data: media, error: fetchError } = await mediaQuery.single();

    if (fetchError || !media) throw new Error("Arquivo não encontrado");

    if (!["pending", "failed"].includes(media.status)) {
      return new Response(
        JSON.stringify({ success: true, message: "Arquivo não está disponível para processamento" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { data: claimedMedia, error: claimError } = await supabase
      .from("media_files")
      .update({
        status: "processing",
        error_message: null,
        last_attempt_at: new Date().toISOString(),
      })
      .eq("id", mediaFileId)
      .eq("status", media.status)
      .select("id")
      .maybeSingle();
    if (claimError) throw claimError;
    if (!claimedMedia) {
      return new Response(JSON.stringify({ success: true, message: "Arquivo já foi assumido por outro processamento" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    claimed = true;

    const userId = media.user_id as string;
    if (!userId) throw new Error("Arquivo sem usuário associado");

    // Plan limits (files/month)
    const planState = await enforcePlanBeforeProcessing(userId);

    // Bloquear se limite atingido e overage desativado
    if (planState.usedBefore >= planState.limit && !planState.overageEnabled) {
      await supabase.from('media_files').update({
        status: 'skipped',
        error_message: `Limite do plano atingido (${planState.usedBefore}/${planState.limit}). Excedente desativado para esta conta.`,
        is_permanent_failure: true,
      }).eq('id', mediaFileId)

      await supabase.from('sync_logs').insert({
        user_id: userId,
        media_file_id: mediaFileId,
        action: 'automation_skipped',
        status: 'completed',
        message: `Limite do plano atingido — excedente desativado`,
        metadata: {
          layer: 'plan',
          used: planState.usedBefore,
          limit: planState.limit,
          overage_enabled: false,
        },
        source: 'process-media',
      })

      return new Response(
        JSON.stringify({ success: true, message: 'Arquivo ignorado: limite do plano atingido e excedente desativado' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }

    const gate = await assertAutomationAllowed(supabase, {
      userId,
      connectionId: media.whatsapp_connection_id as string | null,
      senderPhone: media.sender_phone as string | null,
    });

    if (!gate.allowed) {
      await supabase
        .from("media_files")
        .update({
          status: "skipped",
          error_message: gate.reason,
          is_permanent_failure: true,
        })
        .eq("id", mediaFileId);

      await supabase.from("sync_logs").insert({
        user_id: userId,
        media_file_id: mediaFileId,
        action: "automation_skipped",
        status: "completed",
        message: gate.reason,
        metadata: {
          layer: gate.layer,
          reason: gate.reason,
          sender_phone: media.sender_phone,
          connection_id: media.whatsapp_connection_id,
        },
        source: "process-media",
      });

      return new Response(
        JSON.stringify({ success: true, message: `Arquivo ignorado por política: ${gate.reason}` }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // User settings control which media types are processed
    const { data: settings } = await supabase
      .from("user_settings")
      .select(
        "auto_sync_enabled, sync_images, sync_videos, sync_audio, sync_documents, folder_structure, notification_on_success",
      )
      .eq("user_id", userId)
      .maybeSingle();

    if (settings && settings.auto_sync_enabled === false) {
      throw new Error("Sincronização automática está desativada nas configurações.");
    }

    const fileType = (media.file_type || "document") as SyncFileType;
    const typeAllowed =
      (fileType === "image" && (settings?.sync_images ?? true)) ||
      (fileType === "video" && (settings?.sync_videos ?? true)) ||
      (fileType === "audio" && (settings?.sync_audio ?? true)) ||
      (fileType === "document" && (settings?.sync_documents ?? true));

    if (!typeAllowed) {
      throw new Error(`Sincronização de ${fileType} desativada nas configurações.`);
    }

    const { accessToken } = await resolveMetaCredentials(media as Record<string, unknown>)
    const { buffer: fileBuffer, contentType } = await downloadMetaMedia(
      media.whatsapp_media_id as string,
      accessToken,
    )

    const googleClientId = Deno.env.get("GOOGLE_CLIENT_ID");
    const googleClientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
    if (!googleClientId || !googleClientSecret) {
      throw new Error("GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET não configurados nos secrets.");
    }

    const googleAccount = await resolveGoogleAccount(media as Record<string, unknown>);
    const accountRow = googleAccount.row as Record<string, unknown>;
    let googleToken = (accountRow.access_token as string | null) || null;
    const refreshToken = (accountRow.refresh_token as string | null) || null;
    const tokenExpiresAt = (accountRow.token_expires_at as string | null) || null;

    if (!googleToken && !refreshToken) {
      throw new Error("Google Drive não conectado. Conecte o Google Drive nas configurações.");
    }

    const shouldRefresh =
      !googleToken ||
      (tokenExpiresAt &&
        new Date(tokenExpiresAt).getTime() - Date.now() < TOKEN_EXPIRY_BUFFER_MS);

    if (shouldRefresh) {
      if (!refreshToken) {
        throw new Error("Refresh token do Google não disponível. Reconecte o Google Drive.");
      }

      const refreshed = await refreshGoogleAccessToken(
        googleClientId,
        googleClientSecret,
        refreshToken,
      );
      googleToken = refreshed.access_token;
      const newExpiresAt = new Date(Date.now() + refreshed.expires_in * 1000).toISOString();

      if (googleAccount.source === "multi") {
        await supabase
          .from("google_drive_accounts")
          .update({ access_token: googleToken, token_expires_at: newExpiresAt })
          .eq("id", accountRow.id as string);
      } else {
        await supabase
          .from("connections")
          .update({
            google_access_token: googleToken,
            google_token_expires_at: newExpiresAt,
          })
          .eq("user_id", userId);
      }
    }

    const folderStructure = (settings?.folder_structure as string | null) || "sender_date_type";
    const baseFolderPath =
      (accountRow.root_folder_path as string | null) ||
      (accountRow.google_root_folder as string | null) ||
      "/SwiftWapDrive";
    const rawSender = (media.sender_name as string | null)?.trim() ||
                      (media.sender_phone as string | null)?.trim() ||
                      'desconhecido'
    const senderIdentifier = rawSender.replace(/[^a-zA-Z0-9\s\+\-\_]/g, '').trim().slice(0, 50)
    const targetPath = buildFolderPath(baseFolderPath, fileType, media.received_at, folderStructure, senderIdentifier);
    
    // Busca ID da pasta no cache antes de criar no Drive
    const googleAccountId = googleAccount.source === "multi" 
      ? (accountRow.id as string) 
      : 'legacy'
    
    // Adquire lock exclusivo por usuário para evitar criação paralela de pastas.
    // Sem atalho de cache: ensureDrivePath valida cada nível no Drive,
    // senão pasta órfã na lixeira recebe o upload e o arquivo "some".
    await acquireUserLock(userId)
    let targetFolderId: string
    let rootFolderId: string | null
    try {
      ({ folderId: targetFolderId, rootFolderId } = await ensureDrivePath(
        googleToken!,
        targetPath,
        userId,
        googleAccountId,
        baseFolderPath,
      ))
    } finally {
      // Sempre libera o lock, mesmo em caso de erro
      await releaseUserLock(userId)
    }

    const fileName = buildFileName({
      fileType: media.file_type as string,
      receivedAt: (media as { received_at?: string }).received_at ?? new Date().toISOString(),
      senderName: media.sender_name as string | null,
      senderPhone: media.sender_phone as string | null,
      originalFileName: media.file_name as string | null,
      mimeType: (media.mime_type || contentType) as string | null,
    })

    const reservedFileId = await reserveDriveFileId(googleToken!, mediaFileId, googleAccount.source === "multi" ? accountRow.id as string : null);
    const { fileId: driveFileId, webViewLink } = await uploadToGoogleDrive(
      googleToken!,
      reservedFileId,
      fileName,
      fileBuffer,
      media.mime_type || contentType,
      targetFolderId,
    );

    const { error: completionError } = await supabase
      .from("media_files")
      .update({
        status: "completed",
        file_name: fileName,
        google_drive_file_id: driveFileId,
        google_drive_url: webViewLink,
        google_drive_folder_id: targetFolderId,
        google_drive_account_id: googleAccount.source === "multi" ? (accountRow.id as string) : null,
        file_size_bytes: fileBuffer.byteLength,
        processed_at: new Date().toISOString(),
        uploaded_at: new Date().toISOString(),
        error_message: null,
      })
      .eq("id", mediaFileId);
    if (completionError) throw completionError;
    claimed = false;

    // root_folder_id é a pasta raiz configurada (baseFolderPath), não a
    // pasta-folha do arquivo — gravar a folha quebrava o link "abrir no
    // Drive" e escondia a árvore real. Corrige também valor antigo errado.
    if (googleAccount.source === "multi" && accountRow.id && rootFolderId &&
        accountRow.root_folder_id !== rootFolderId) {
      await supabase
        .from("google_drive_accounts")
        .update({ root_folder_id: rootFolderId })
        .eq("id", accountRow.id as string)
    }

    await registerPlanUsage(userId, mediaFileId, planState.usedBefore, planState.limit, planState.planName);

    await supabase.from("sync_logs").insert({
      user_id: userId,
      media_file_id: mediaFileId,
      action: "process_media",
      status: "completed",
      message: `Arquivo ${media.file_name} processado e enviado ao Drive`,
      metadata: {
        drive_file_id: driveFileId,
        file_size: fileBuffer.byteLength,
        duration_ms: Date.now() - startTime,
        folder_path: targetPath,
      },
      source: "process-media",
    });

    try {
      // Etapa 4: com a flag de push ligada, o aviso é do sistema novo
      // (preferências + agrupamento no send-push). Com o organizador
      // ligado, quem avisa é o organize-media ("documento organizado"
      // ou "aguardando revisão"); sem organizador, avisa aqui que o
      // arquivo novo foi salvo. Flag desligada: comportamento antigo
      // (notification_on_success), agora autenticado como interno.
      const { data: pushSettings } = await supabase
        .from("user_settings")
        .select("push_notifications_enabled, organizer_enabled")
        .eq("user_id", userId)
        .maybeSingle();
      const senderLabel = (media.sender_name as string | null)?.trim() ||
        (media.sender_phone as string | null)?.trim() ||
        "contato desconhecido";

      if (pushSettings?.push_notifications_enabled) {
        if (!pushSettings.organizer_enabled) {
          await dispatchPushEvent({
            userId,
            eventType: "new_document",
            data: { clientName: senderLabel, fileName: media.file_name as string },
          });
        }
      } else if (settings?.notification_on_success) {
        const fileTypeLabels: Record<string, string> = {
          image: "Imagem",
          video: "Vídeo",
          audio: "Áudio",
          document: "Documento",
        };
        const typeLabel = fileTypeLabels[media.file_type as string] || "Arquivo";
        const fileSizeKb = fileBuffer.byteLength > 0
          ? ` · ${Math.round(fileBuffer.byteLength / 1024)} KB`
          : "";
        await dispatchPushEvent({
          userId,
          eventType: "legacy_file_saved",
          legacyTitle: `${typeLabel} de ${senderLabel}`,
          legacyBody: `${media.file_name}${fileSizeKb}`,
          legacyUrl: "/",
        });
      }
    } catch (pushErr) {
      console.warn("[process-media] Falha ao enviar push notification (não bloqueante):", pushErr);
    }

    return new Response(
      JSON.stringify({ success: true, message: "Arquivo processado com sucesso" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("[ERROR]", err);

    if (mediaFileId && claimed) {
      const { data: currentMedia } = await supabase
        .from("media_files")
        .select("retry_count, user_id")
        .eq("id", mediaFileId)
        .single();

      const retryCount = (currentMedia?.retry_count || 0) + 1;
      const rawMessage = String(err);
      const policyFailure = /Limite do plano|desativada nas configurações|desativado nas configurações|Automação pausada|Contato bloqueado|Conta desativada/i.test(
        rawMessage,
      );
      const isPermanentFailure = policyFailure || retryCount >= 3;

      await supabase
        .from("media_files")
        .update({
          status: "failed",
          error_message: rawMessage,
          retry_count: retryCount,
          is_permanent_failure: isPermanentFailure,
        })
        .eq("id", mediaFileId);

      if (currentMedia?.user_id) {
        await supabase.from("sync_logs").insert({
          user_id: currentMedia.user_id,
          media_file_id: mediaFileId,
          action: "process_media",
          status: "failed",
          message: rawMessage,
          metadata: { retry_count: retryCount, is_permanent: isPermanentFailure },
          source: "process-media",
        });
      }
    }

    return new Response(
      JSON.stringify({ success: false, message: String(err) }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 },
    );
  } finally {
    console.log(`[END] process-media (${Date.now() - startTime}ms)`);
  }
});
