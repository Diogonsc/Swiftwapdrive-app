/**
 * send-push — Web Push (VAPID + aes128gcm) via Web Crypto apenas.
 * RFC 8291 (encrypted-content-encoding) + RFC 8292 (VAPID).
 *
 * Etapa 4: dispatcher único dos avisos ao profissional no PWA.
 * Ações:
 * - get_public_key: devolve a chave pública VAPID (é pública; garante
 *   o par com a chave privada dos secrets, sem depender de env do front).
 * - test: usuário autenticado testa o próprio aparelho.
 * - event: somente chamada interna (segredo interno/service role).
 *   Respeita flag push_notifications_enabled, preferência por tipo,
 *   cooldown/agrupamento e dedupe (ver _shared/pushNotifications.ts).
 * Sem autenticação válida, nenhum push é enviado.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { isInternalRequest } from "../_shared/internalAuth.ts";
import {
  buildPushMessage,
  isPushEventType,
  normalizePushLanguage,
  PUSH_PREF_COLUMN,
  shouldSuppressForCooldown,
  type PushEventData,
  type PushEventType,
} from "../_shared/pushNotifications.ts";

function urlB64ToBytes(s: string): Uint8Array {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const b64 = (s + pad).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToUrlB64(buf: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
  const b64 = btoa(bin);
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, data);
  return new Uint8Array(sig);
}

function hkdfExtract(salt: Uint8Array, ikm: Uint8Array): Promise<Uint8Array> {
  return hmacSha256(salt, ikm);
}

async function hkdfExpand(prk: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const out: number[] = [];
  let t = new Uint8Array(0);
  let counter = 0;
  while (out.length < length) {
    counter++;
    const c = new Uint8Array([counter]);
    const input = new Uint8Array(t.length + info.length + 1);
    input.set(t, 0);
    input.set(info, t.length);
    input.set(c, t.length + info.length);
    t = await hmacSha256(prk, input);
    for (let i = 0; i < t.length && out.length < length; i++) out.push(t[i]);
  }
  return new Uint8Array(out);
}

async function hkdfFull(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const prk = await hkdfExtract(salt, ikm);
  return hkdfExpand(prk, info, length);
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const n = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** IKM de 32 bytes para aes128gcm (mesmo fluxo que web-push-libs / http_ece webpushSecret). */
async function webPushIkm(
  authSecret: Uint8Array,
  ecdhSecret: Uint8Array,
  receiverPub: Uint8Array,
  senderPub: Uint8Array,
): Promise<Uint8Array> {
  const info = concatBytes(
    new TextEncoder().encode("WebPush: info\0"),
    receiverPub,
    senderPub,
  );
  return hkdfFull(authSecret, ecdhSecret, info, 32);
}

function generateNonce(baseNonce: Uint8Array, counter: number): Uint8Array {
  const nonce = new Uint8Array(baseNonce);
  const view = new DataView(nonce.buffer, nonce.byteOffset + nonce.length - 6, 6);
  let m = 0n;
  for (let i = 0; i < 6; i++) m = (m << 8n) | BigInt(nonce[nonce.length - 6 + i]);
  const c = BigInt(counter);
  const low = (m ^ c) & 0xffffffn;
  const high = (((m >> 24n) ^ (c >> 24n)) & 0xffffffn) << 24n;
  const x = low + high;
  let v = x;
  for (let i = 5; i >= 0; i--) {
    nonce[nonce.length - 6 + i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return nonce;
}

function derEcdsaSigToRawP256(der: Uint8Array): Uint8Array {
  let off = 0;
  if (der[off++] !== 0x30) throw new Error("Invalid DER signature");
  let seqLen = der[off++];
  if (seqLen & 0x80) {
    const n = seqLen & 0x7f;
    seqLen = 0;
    for (let j = 0; j < n; j++) seqLen = (seqLen << 8) | der[off++];
  }
  if (der[off++] !== 0x02) throw new Error("Expected r");
  const rLen = der[off++];
  let r = der.slice(off, off + rLen);
  off += rLen;
  if (der[off++] !== 0x02) throw new Error("Expected s");
  const sLen = der[off++];
  let s = der.slice(off, off + sLen);
  if (r[0] === 0) r = r.slice(1);
  if (s[0] === 0) s = s.slice(1);
  const out = new Uint8Array(64);
  out.set(r, 32 - r.length);
  out.set(s, 64 - s.length);
  return out;
}

function pad32(b: Uint8Array): Uint8Array {
  if (b.length >= 32) return b.slice(-32);
  const p = new Uint8Array(32);
  p.set(b, 32 - b.length);
  return p;
}

async function signVapidJwt(
  audience: string,
  subject: string,
  privateKeyD: Uint8Array,
  publicKeyUncompressed: Uint8Array,
): Promise<string> {
  if (publicKeyUncompressed.length !== 65 || publicKeyUncompressed[0] !== 0x04) {
    throw new Error("VAPID public key must be 65-byte uncompressed SEC1");
  }
  const x = publicKeyUncompressed.slice(1, 33);
  const y = publicKeyUncompressed.slice(33, 65);
  const d = pad32(privateKeyD);

  const jwk = {
    kty: "EC",
    crv: "P-256",
    d: bytesToUrlB64(d),
    x: bytesToUrlB64(x),
    y: bytesToUrlB64(y),
    ext: true,
  };

  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );

  const header = { typ: "JWT", alg: "ES256" };
  const payload = {
    aud: audience,
    exp: Math.floor(Date.now() / 1000) + 43200,
    sub: subject,
  };

  const enc = new TextEncoder();
  const headerB64 = bytesToUrlB64(enc.encode(JSON.stringify(header)));
  const payloadB64 = bytesToUrlB64(enc.encode(JSON.stringify(payload)));
  const signingInput = `${headerB64}.${payloadB64}`;
  const derSig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    enc.encode(signingInput),
  );
  const rawSig = derEcdsaSigToRawP256(new Uint8Array(derSig));
  const sigB64 = bytesToUrlB64(rawSig);
  return `${signingInput}.${sigB64}`;
}

async function encryptAes128GcmWebPush(
  plaintext: Uint8Array,
  uaPublicKey: Uint8Array,
  authSecret: Uint8Array,
): Promise<Uint8Array> {
  if (uaPublicKey.length !== 65 || uaPublicKey[0] !== 0x04) {
    throw new Error("p256dh must be 65-byte uncompressed key");
  }

  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );

  const importedUa = await crypto.subtle.importKey(
    "raw",
    uaPublicKey,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );

  const sharedBits = await crypto.subtle.deriveBits(
    { name: "ECDH", public: importedUa },
    keyPair.privateKey,
    256,
  );
  const ecdhSecret = new Uint8Array(sharedBits);

  const localPubRaw = new Uint8Array(
    await crypto.subtle.exportKey("raw", keyPair.publicKey),
  );

  const ikm = await webPushIkm(authSecret, ecdhSecret, uaPublicKey, localPubRaw);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hkdfExtract(salt, ikm);

  const keyInfo = new TextEncoder().encode("Content-Encoding: aes128gcm\0");
  const nonceInfo = new TextEncoder().encode("Content-Encoding: nonce\0");

  const cek = await hkdfExpand(prk, keyInfo, 16);
  const nonceBase = await hkdfExpand(prk, nonceInfo, 12);

  const aesKey = await crypto.subtle.importKey(
    "raw",
    cek,
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );

  const recordPad = new Uint8Array([2]);
  const toEncrypt = concatBytes(plaintext, recordPad);
  const nonce = generateNonce(nonceBase, 0);

  const cipherFull = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, tagLength: 128 },
    aesKey,
    toEncrypt,
  );
  const cipher = new Uint8Array(cipherFull);

  const rs = 4096;
  const keyid = localPubRaw;
  const header = new Uint8Array(16 + 4 + 1 + keyid.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, rs, false);
  header[20] = keyid.length;
  header.set(keyid, 21);

  return concatBytes(header, cipher);
}

function pushAudienceFromEndpoint(endpoint: string): string {
  const u = new URL(endpoint);
  return u.origin;
}


interface PushRequestBody {
  action?: string;
  userId?: string;
  eventType?: string;
  data?: PushEventData;
  dedupeKey?: string;
  // Fluxo legado (pré-Etapa 4): título/corpo prontos, só interno.
  title?: string;
  body?: string;
  url?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AdminClient = any;

async function logPushEvent(
  admin: AdminClient,
  row: {
    userId: string;
    eventType: PushEventType;
    status: string;
    clientName?: string | null;
    dedupeKey?: string | null;
    devicesSent?: number;
    devicesFailed?: number;
  },
): Promise<void> {
  try {
    await admin.from("push_notification_events").insert({
      user_id: row.userId,
      event_type: row.eventType,
      status: row.status,
      client_name: row.clientName ?? null,
      dedupe_key: row.dedupeKey ?? null,
      devices_sent: row.devicesSent ?? 0,
      devices_failed: row.devicesFailed ?? 0,
    });
  } catch (err) {
    console.warn("[send-push] log event:", err);
  }
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  const json = (payload: unknown, status = 200) =>
    new Response(JSON.stringify(payload), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const vapidPublicB64 = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
  const vapidPrivateB64 = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
  const vapidSubject = Deno.env.get("VAPID_SUBJECT") ?? "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  let bodyJson: PushRequestBody;
  try {
    bodyJson = (await req.json()) as PushRequestBody;
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  // Chave pública VAPID: pública por definição, sem segredo envolvido.
  if (bodyJson.action === "get_public_key") {
    if (!vapidPublicB64) return json({ publicKey: null, configured: false });
    return json({ publicKey: vapidPublicB64, configured: true });
  }

  if (!vapidPublicB64 || !vapidPrivateB64 || !vapidSubject) {
    console.warn("[send-push] VAPID_* secrets não configurados");
    return json({ sent: 0, failed: 0, skipped: true, reason: "vapid_not_configured" });
  }

  const admin: AdminClient = createClient(supabaseUrl, serviceKey);
  const isInternal = isInternalRequest(req.headers, {
    internalSecret: Deno.env.get("INTERNAL_FUNCTION_SECRET"),
    serviceRoleKey: serviceKey,
  });

  // Resolve usuário e tipo do evento conforme a ação.
  let userId: string | null = null;
  let eventType: PushEventType;
  if (bodyJson.action === "test") {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
    const anon = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error } = await anon.auth.getUser();
    if (error || !user) return json({ error: "Unauthorized" }, 401);
    userId = user.id; // teste sempre para o próprio usuário do JWT
    eventType = "test";
  } else {
    // Evento (e legado) só de chamada interna entre funções/cron.
    if (!isInternal) return json({ error: "Unauthorized" }, 401);
    userId = typeof bodyJson.userId === "string" ? bodyJson.userId : null;
    eventType = isPushEventType(bodyJson.eventType)
      ? bodyJson.eventType
      : "legacy_file_saved";
    if (!userId) return json({ error: "userId é obrigatório" }, 400);
  }

  const data: PushEventData = bodyJson.data ?? {};
  const dedupeKey = typeof bodyJson.dedupeKey === "string" && bodyJson.dedupeKey
    ? bodyJson.dedupeKey.slice(0, 200)
    : null;

  // Dedupe: checklist completo e resumo diário nunca repetem.
  if (dedupeKey) {
    const { data: existing } = await admin
      .from("push_notification_events")
      .select("id")
      .eq("dedupe_key", dedupeKey)
      .maybeSingle();
    if (existing) {
      return json({ sent: 0, failed: 0, skipped: true, reason: "duplicate" });
    }
  }

  // Flag + preferência por tipo (legado pré-Etapa 4 mantém o
  // comportamento antigo controlado por notification_on_success).
  if (eventType !== "legacy_file_saved") {
    const prefColumn = PUSH_PREF_COLUMN[eventType];
    const columns = ["push_notifications_enabled", ...(prefColumn ? [prefColumn] : [])].join(", ");
    const { data: settings } = await admin
      .from("user_settings")
      .select(columns)
      .eq("user_id", userId)
      .maybeSingle();
    if (!settings?.push_notifications_enabled) {
      await logPushEvent(admin, {
        userId, eventType, status: "skipped_flag_off",
        clientName: data.clientName, dedupeKey,
      });
      return json({ sent: 0, failed: 0, skipped: true, reason: "flag_off" });
    }
    if (prefColumn && settings[prefColumn] === false) {
      await logPushEvent(admin, {
        userId, eventType, status: "skipped_pref_off",
        clientName: data.clientName, dedupeKey,
      });
      return json({ sent: 0, failed: 0, skipped: true, reason: "pref_off" });
    }
  }

  // Agrupamento/cooldown: lote de documentos vira um aviso só.
  let groupedCount = 1;
  const { data: lastSent } = await admin
    .from("push_notification_events")
    .select("created_at")
    .eq("user_id", userId)
    .eq("event_type", eventType)
    .eq("status", "sent")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (shouldSuppressForCooldown({ eventType, lastSentAt: lastSent?.created_at })) {
    await logPushEvent(admin, {
      userId, eventType, status: "suppressed_cooldown",
      clientName: data.clientName, dedupeKey,
    });
    return json({ sent: 0, failed: 0, skipped: true, reason: "cooldown_grouped" });
  }
  if (eventType === "new_document" || eventType === "review_queue") {
    const since = lastSent?.created_at
      ?? new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count } = await admin
      .from("push_notification_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("event_type", eventType)
      .eq("status", "suppressed_cooldown")
      .gt("created_at", since);
    groupedCount = 1 + (count ?? 0);
  }

  const { data: rows, error } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth, language")
    .eq("user_id", userId);
  if (error) {
    console.error("[send-push] select subscriptions:", error);
    return json({ sent: 0, failed: 0, error: error.message }, 500);
  }
  if (!rows || rows.length === 0) {
    await logPushEvent(admin, {
      userId, eventType, status: "skipped_no_subscription",
      clientName: data.clientName, dedupeKey,
    });
    return json({ sent: 0, failed: 0, skipped: true, reason: "no_subscription" });
  }

  const vapidPubBytes = urlB64ToBytes(vapidPublicB64);
  const vapidPrivBytes = urlB64ToBytes(vapidPrivateB64);
  const ttl = eventType === "test" ? "3600" : "86400";
  let sent = 0;
  let failed = 0;

  for (const row of rows) {
    const endpoint = row.endpoint as string;
    try {
      const message = eventType === "legacy_file_saved" && bodyJson.title
        ? {
          title: bodyJson.title,
          body: bodyJson.body || "Arquivo salvo no Drive",
          url: bodyJson.url || "/",
          tag: "swiftwapdrive-file-saved",
          renotify: false,
        }
        : buildPushMessage(eventType, normalizePushLanguage(row.language), {
          ...data,
          groupedCount,
        });
      const payloadJson = new TextEncoder().encode(JSON.stringify(message));

      const uaPub = urlB64ToBytes(row.p256dh as string);
      const authSecret = urlB64ToBytes(row.auth as string);
      const encryptedBody = await encryptAes128GcmWebPush(payloadJson, uaPub, authSecret);
      const jwt = await signVapidJwt(
        pushAudienceFromEndpoint(endpoint),
        vapidSubject,
        vapidPrivBytes,
        vapidPubBytes,
      );
      const pushBody = encryptedBody.buffer.slice(
        encryptedBody.byteOffset,
        encryptedBody.byteOffset + encryptedBody.byteLength,
      ) as ArrayBuffer;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `vapid t=${jwt}, k=${vapidPublicB64}`,
          "Content-Type": "application/octet-stream",
          "Content-Encoding": "aes128gcm",
          TTL: ttl,
          Urgency: eventType === "checklist_completed" ? "high" : "normal",
        },
        body: pushBody,
      });

      if (res.status === 410 || res.status === 404) {
        // Inscrição morta (app desinstalado/permissão revogada): limpa.
        await admin.from("push_subscriptions").delete().eq("id", row.id);
        failed++;
        continue;
      }
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        console.warn(`[send-push] HTTP ${res.status} subscription ${row.id}:`, text.slice(0, 200));
        failed++;
        continue;
      }
      sent++;
    } catch (err) {
      console.warn("[send-push] subscription error:", row.id, err);
      failed++;
    }
  }

  await logPushEvent(admin, {
    userId,
    eventType,
    status: sent > 0 ? "sent" : "failed",
    clientName: data.clientName,
    dedupeKey,
    devicesSent: sent,
    devicesFailed: failed,
  });

  return json({ sent, failed, groupedCount });
});
