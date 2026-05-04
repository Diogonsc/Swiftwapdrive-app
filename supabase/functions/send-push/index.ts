/**
 * send-push — Web Push (VAPID + aes128gcm) via Web Crypto apenas.
 * RFC 8291 (encrypted-content-encoding) + RFC 8292 (VAPID).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  const vapidPublicB64 = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
  const vapidPrivateB64 = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
  const vapidSubject = Deno.env.get("VAPID_SUBJECT") ?? "";

  if (!vapidPublicB64 || !vapidPrivateB64 || !vapidSubject) {
    console.warn("[send-push] VAPID_* secrets não configurados");
    return new Response(JSON.stringify({ sent: 0, failed: 0, skipped: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const vapidPubBytes = urlB64ToBytes(vapidPublicB64);
  const vapidPrivBytes = urlB64ToBytes(vapidPrivateB64);

  let bodyJson: { userId?: string; title?: string; body?: string; url?: string };
  try {
    bodyJson = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const { userId, title, body, url } = bodyJson;
  if (!userId || typeof title !== "string" || typeof body !== "string") {
    return new Response(JSON.stringify({ error: "userId, title e body são obrigatórios" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const { data: rows, error } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", userId);

  if (error) {
    console.error("[send-push] select:", error);
    return new Response(JSON.stringify({ sent: 0, failed: 0, error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const payloadJson = new TextEncoder().encode(
    JSON.stringify({
      title: title || "SwiftWapDrive",
      body: body || "Arquivo salvo no Drive",
      url: url || "/",
    }),
  );

  let sent = 0;
  let failed = 0;

  for (const row of rows ?? []) {
    const endpoint = row.endpoint as string;
    const p256dhB64 = row.p256dh as string;
    const authB64 = row.auth as string;

    try {
      const uaPub = urlB64ToBytes(p256dhB64);
      const authSecret = urlB64ToBytes(authB64);
      const encryptedBody = await encryptAes128GcmWebPush(payloadJson, uaPub, authSecret);

      const audience = pushAudienceFromEndpoint(endpoint);
      const jwt = await signVapidJwt(audience, vapidSubject, vapidPrivBytes, vapidPubBytes);
      const authorization = `vapid t=${jwt}, k=${vapidPublicB64}`;

      const pushBody = encryptedBody.buffer.slice(
        encryptedBody.byteOffset,
        encryptedBody.byteOffset + encryptedBody.byteLength,
      ) as ArrayBuffer;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: authorization,
          "Content-Type": "application/octet-stream",
          "Content-Encoding": "aes128gcm",
          TTL: "86400",
        },
        body: pushBody,
      });

      if (res.status === 410 || res.status === 404) {
        await supabase.from("push_subscriptions").delete().eq("id", row.id);
        failed++;
        continue;
      }

      if (!res.ok) {
        const t = await res.text().catch(() => "");
        console.warn(`[send-push] HTTP ${res.status} para subscription ${row.id}:`, t.slice(0, 200));
        failed++;
        continue;
      }

      sent++;
    } catch (e) {
      console.warn("[send-push] subscription error:", row.id, e);
      failed++;
    }
  }

  return new Response(JSON.stringify({ sent, failed }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
