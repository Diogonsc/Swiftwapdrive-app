/**
 * extract-media-data — Classificação de documentos via IA (Fase 1 MVP).
 * Disparada de forma assíncrona pelo trigger em media_files.status = completed.
 *
 * O helper de Google Drive fica inline neste arquivo (Supabase Edge Functions
 * não inclui _shared no bundle de deploy de funções isoladas).
 */
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { isInternalRequest } from "../_shared/internalAuth.ts";
import {
  evaluateChecklistForUser,
  syncChecklistCompletedAt,
  type ChecklistRow,
} from "../_shared/checklistReminder.ts";
import { dispatchPushEvent } from "../_shared/pushDispatch.ts";

// ---------------------------------------------------------------------------
// googleDriveClient (inline — espelha process-media/index.ts)
// ---------------------------------------------------------------------------

const TOKEN_EXPIRY_BUFFER_MS = 5 * 60 * 1000;

type MediaFileRow = {
  id: string;
  user_id: string;
  whatsapp_connection_id: string | null;
  google_drive_account_id: string | null;
  google_drive_file_id: string | null;
  file_type: string;
};

type GoogleAccountSource =
  | { source: "multi"; row: Record<string, unknown> }
  | { source: "legacy"; row: Record<string, unknown> };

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
    console.error("[extract-media-data] REFRESH ERROR:", err);
    throw new Error("Falha ao renovar token do Google. Reconecte o Google Drive.");
  }

  return res.json();
}

async function resolveGoogleAccount(
  supabase: SupabaseClient,
  media: MediaFileRow,
): Promise<GoogleAccountSource> {
  const userId = media.user_id;
  const whatsappConnectionId = media.whatsapp_connection_id;
  const fileType = media.file_type;
  const explicitGoogleAccountId = media.google_drive_account_id;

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

async function getGoogleAccessTokenForMedia(
  supabase: SupabaseClient,
  media: MediaFileRow,
): Promise<string> {
  const googleClientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const googleClientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  if (!googleClientId || !googleClientSecret) {
    throw new Error("GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET não configurados.");
  }

  const googleAccount = await resolveGoogleAccount(supabase, media);
  const accountRow = googleAccount.row;
  const isLegacy = googleAccount.source === "legacy";

  let accessToken = (isLegacy
    ? accountRow.google_access_token
    : accountRow.access_token) as string | null;
  const refreshToken = (isLegacy
    ? accountRow.google_refresh_token
    : accountRow.refresh_token) as string | null;
  const tokenExpiresAt = (isLegacy
    ? accountRow.google_token_expires_at
    : accountRow.token_expires_at) as string | null;

  if (!accessToken && !refreshToken) {
    throw new Error("Google Drive não conectado. Reconecte o Google Drive.");
  }

  const shouldRefresh = !accessToken ||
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
    accessToken = refreshed.access_token;
    const newExpiresAt = new Date(Date.now() + refreshed.expires_in * 1000).toISOString();

    if (isLegacy) {
      await supabase
        .from("connections")
        .update({
          google_access_token: accessToken,
          google_token_expires_at: newExpiresAt,
        })
        .eq("user_id", media.user_id);
    } else {
      await supabase
        .from("google_drive_accounts")
        .update({ access_token: accessToken, token_expires_at: newExpiresAt })
        .eq("id", accountRow.id as string);
    }
  }

  return accessToken as string;
}

async function downloadGoogleDriveFile(
  accessToken: string,
  fileId: string,
): Promise<{ buffer: ArrayBuffer; mimeType: string }> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Falha ao baixar arquivo do Drive (HTTP ${res.status}): ${err}`);
  }

  const mimeType = res.headers.get("content-type") || "application/octet-stream";
  const buffer = await res.arrayBuffer();
  return { buffer, mimeType };
}

// ---------------------------------------------------------------------------
// Classificação (Fase 1 MVP)
// ---------------------------------------------------------------------------

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const CONFIDENCE_THRESHOLD = 0.7;
const LEVEL1_MODEL = Deno.env.get("GEMINI_EXTRACTION_MODEL") || "gemini-2.0-flash-lite";
const LEVEL2_MODEL = Deno.env.get("ANTHROPIC_EXTRACTION_MODEL") || "claude-haiku-4-5-20251001";

const DOCUMENT_CATEGORIES = [
  "identification",
  "financial_receipt",
  "proof_of_residence",
  "contract",
  "invoice",
  "other",
] as const;

type DocumentCategory = typeof DOCUMENT_CATEGORIES[number];

type ClassificationResult = {
  document_category: DocumentCategory;
  confidence_score: number;
  model_used: string;
  extracted_fields: Record<string, unknown>;
  input_tokens?: number | null;
  output_tokens?: number | null;
};

const EXTRACTION_PROMPT_SUFFIX = `
Retorne APENAS um JSON válido (sem markdown) no formato:
{
  "document_category": "<categoria>",
  "confidence_score": <0.0-1.0>,
  "extracted_fields": {}
}

Categorias permitidas: identification, financial_receipt, proof_of_residence, contract, invoice, other.

Schemas de extracted_fields por categoria:

1) financial_receipt:
{"amount":<número ou null>,"currency":"BRL","transaction_date":"YYYY-MM-DD ou null","payee_name":"...","payer_name":"...","transaction_type":"pix"|"transfer"|"boleto"|"other"|null}

2) proof_of_residence:
{"holder_name":"...","issue_date":"YYYY-MM-DD ou null","issuer_name":"concessionária/empresa ou null"}

3) contract:
{"title":"...","party_names":["parte1","parte2"],"contract_date":"YYYY-MM-DD ou null"}

4) invoice:
{"invoice_number":"...","amount":<número ou null>,"currency":"BRL","issue_date":"YYYY-MM-DD ou null","issuer_name":"..."}

5) identification ou other: extracted_fields deve ser {} (apenas classificar; NÃO extrair CPF/RG).

Não invente valores — use null quando não estiver legível.`;

function bytesToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function parseCategoryFields(
  category: DocumentCategory,
  raw: unknown,
): Record<string, unknown> {
  if (category === "identification" || category === "other") return {};
  if (!raw || typeof raw !== "object") return {};

  const obj = { ...(raw as Record<string, unknown>) };

  if (category === "financial_receipt") {
    const amount = obj.amount != null ? Number(obj.amount) : null;
    return {
      amount: amount != null && Number.isFinite(amount) ? amount : null,
      currency: typeof obj.currency === "string" ? obj.currency : "BRL",
      transaction_date: typeof obj.transaction_date === "string" ? obj.transaction_date : null,
      payee_name: typeof obj.payee_name === "string" ? obj.payee_name : null,
      payer_name: typeof obj.payer_name === "string" ? obj.payer_name : null,
      transaction_type: typeof obj.transaction_type === "string" ? obj.transaction_type : null,
    };
  }

  if (category === "proof_of_residence") {
    return {
      holder_name: typeof obj.holder_name === "string" ? obj.holder_name : null,
      issue_date: typeof obj.issue_date === "string" ? obj.issue_date : null,
      issuer_name: typeof obj.issuer_name === "string" ? obj.issuer_name : null,
    };
  }

  if (category === "contract") {
    const parties = Array.isArray(obj.party_names)
      ? obj.party_names.filter((p): p is string => typeof p === "string")
      : [];
    return {
      title: typeof obj.title === "string" ? obj.title : null,
      party_names: parties,
      contract_date: typeof obj.contract_date === "string" ? obj.contract_date : null,
    };
  }

  if (category === "invoice") {
    const amount = obj.amount != null ? Number(obj.amount) : null;
    return {
      invoice_number: typeof obj.invoice_number === "string" ? obj.invoice_number : null,
      amount: amount != null && Number.isFinite(amount) ? amount : null,
      currency: typeof obj.currency === "string" ? obj.currency : "BRL",
      issue_date: typeof obj.issue_date === "string" ? obj.issue_date : null,
      issuer_name: typeof obj.issuer_name === "string" ? obj.issuer_name : null,
    };
  }

  return {};
}

function parseClassificationPayload(
  raw: string,
  modelUsed: string,
): ClassificationResult | null {
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;

  try {
    const parsed = JSON.parse(jsonMatch[0]) as {
      document_category?: string;
      confidence_score?: number;
      extracted_fields?: unknown;
    };
    const category = parsed.document_category;
    const score = Number(parsed.confidence_score);

    if (!category || !DOCUMENT_CATEGORIES.includes(category as DocumentCategory)) {
      return null;
    }
    if (!Number.isFinite(score) || score < 0 || score > 1) return null;

    const extracted = parseCategoryFields(category as DocumentCategory, parsed.extracted_fields);

    return {
      document_category: category as DocumentCategory,
      confidence_score: score,
      model_used: modelUsed,
      extracted_fields: extracted,
    };
  } catch {
    return null;
  }
}

async function classifyWithGemini(
  buffer: ArrayBuffer,
  mimeType: string,
): Promise<ClassificationResult> {
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) throw new Error("GEMINI_API_KEY não configurada.");

  const prompt = `Você é um classificador e extrator de documentos financeiros brasileiros.
${EXTRACTION_PROMPT_SUFFIX}`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${LEVEL1_MODEL}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType, data: bytesToBase64(buffer) } },
          ],
        }],
        generationConfig: { temperature: 0.1, responseMimeType: "application/json" },
      }),
    },
  );

  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${await res.text()}`);

  const json = await res.json();
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Gemini retornou resposta vazia.");

  const parsed = parseClassificationPayload(text, LEVEL1_MODEL);
  if (!parsed) throw new Error("Gemini retornou JSON inválido.");
  parsed.input_tokens = json?.usageMetadata?.promptTokenCount ?? null;
  parsed.output_tokens = json?.usageMetadata?.candidatesTokenCount ?? null;
  return parsed;
}

async function classifyWithAnthropic(
  buffer: ArrayBuffer,
  mimeType: string,
): Promise<ClassificationResult> {
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY não configurada.");

  const mediaType = mimeType.startsWith("image/") || mimeType === "application/pdf"
    ? mimeType
    : "image/jpeg";

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: LEVEL2_MODEL,
      max_tokens: 512,
      temperature: 0.1,
      messages: [{
        role: "user",
        content: [
          {
            type: mediaType === "application/pdf" ? "document" : "image",
            source: { type: "base64", media_type: mediaType, data: bytesToBase64(buffer) },
          },
          {
            type: "text",
            text: `Classifique e extraia dados do documento brasileiro.\n${EXTRACTION_PROMPT_SUFFIX}`,
          },
        ],
      }],
    }),
  });

  if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}: ${await res.text()}`);

  const json = await res.json();
  const text = json?.content?.find((c: { type?: string }) => c.type === "text")?.text;
  if (!text) throw new Error("Anthropic retornou resposta vazia.");

  const parsed = parseClassificationPayload(text, LEVEL2_MODEL);
  if (!parsed) throw new Error("Anthropic retornou JSON inválido.");
  parsed.input_tokens = json?.usage?.input_tokens ?? null;
  parsed.output_tokens = json?.usage?.output_tokens ?? null;
  return parsed;
}

// Etapa 1: Gemini Flash-Lite é o motor barato (Nível 1) quando a chave
// está configurada; sem chave ou em erro, cai para Claude Haiku (Nível 2).
// Nenhuma conta paga é criada aqui — só usa chaves já existentes nos secrets.
// Tokens de uso são gravados para medir custo real por documento.
async function classifyDocument(
  buffer: ArrayBuffer,
  mimeType: string,
): Promise<ClassificationResult> {
  if (Deno.env.get("GEMINI_API_KEY")) {
    try {
      return await classifyWithGemini(buffer, mimeType);
    } catch (err) {
      console.warn("[extract-media-data] Gemini falhou, usando Anthropic:", err);
    }
  }
  return classifyWithAnthropic(buffer, mimeType);
}

function isSupportedForClassification(_fileType: string, mimeType: string): boolean {
  // Só imagem e PDF são legíveis pelo classificador. Áudio, planilha e
  // outros documentos viram not_applicable em vez de erro da IA
  // (casos 18/19 do teste Etapa 1, 2026-12-19).
  return mimeType.startsWith("image/") || mimeType === "application/pdf";
}

type PlanCheckRow = {
  allowed: boolean;
  reason_code: string | null;
  used_count: number;
  limit_count: number;
};

async function checkPlanAllowsExtraction(userId: string): Promise<PlanCheckRow> {
  const { data, error } = await supabase.rpc("plan_allows_ai_extraction", { p_user_id: userId });
  if (error) {
    console.warn("[extract-media-data] plan check RPC error:", error);
    return { allowed: true, reason_code: null, used_count: 0, limit_count: 0 };
  }
  const row = (Array.isArray(data) ? data[0] : data) as PlanCheckRow | undefined;
  return row ?? { allowed: true, reason_code: null, used_count: 0, limit_count: 0 };
}

function planBlockMessage(reason: string | null, used: number, limit: number): string {
  if (reason === "plan_not_eligible") {
    return "Plano atual não inclui classificação inteligente. Faça upgrade para Profissional ou Scale.";
  }
  if (reason === "limit_exceeded") {
    return `Limite mensal de extrações atingido (${used}/${limit}).`;
  }
  return "Extração IA indisponível para este plano.";
}

async function markExtractionFailed(
  mediaFileId: string,
  userId: string,
  message: string,
): Promise<void> {
  const now = new Date().toISOString();
  await supabase.from("media_extractions").upsert({
    media_file_id: mediaFileId,
    user_id: userId,
    extraction_status: "failed",
    error_message: message,
    processed_at: now,
  }, { onConflict: "media_file_id" });
  await supabase.from("media_files").update({ extraction_status: "failed" }).eq("id", mediaFileId);
}

// Etapa 1: organização visível no Drive (flag organizer_enabled decide
// dentro da função; desligada = no-op). Falha aqui não invalida a
// classificação já salva. Também roda no not_applicable, senão áudio/
// planilha ficam na árvore antiga invisível (bug 2026-12-19).
async function invokeOrganizeMedia(mediaFileId: string, userId: string): Promise<void> {
  try {
    await fetch(`${SUPABASE_URL}/functions/v1/organize-media`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        ...(Deno.env.get("INTERNAL_FUNCTION_SECRET")
          ? { "x-internal-secret": Deno.env.get("INTERNAL_FUNCTION_SECRET")! }
          : {}),
      },
      body: JSON.stringify({ media_file_id: mediaFileId, user_id: userId }),
    });
  } catch (err) {
    console.warn("[extract-media-data] organize-media:", err);
  }
}

// Etapa 3: documento classificado pode fechar item de checklist e
// completar a documentação do cliente (alerta no painel/resumo).
// Só com missing_docs_enabled ligada; falha aqui não invalida a
// classificação já salva.
async function updateMissingDocsChecklists(
  userId: string,
  senderPhone: string | null | undefined,
): Promise<void> {
  try {
    const { data: settings } = await supabase
      .from("user_settings")
      .select("missing_docs_enabled")
      .eq("user_id", userId)
      .maybeSingle();
    if (!settings?.missing_docs_enabled) return;

    const { data: checklists } = await supabase
      .from("contact_document_checklists")
      .select("*")
      .eq("user_id", userId);
    const phone = (senderPhone ?? "").replace(/\D/g, "");
    for (const checklist of (checklists ?? []) as ChecklistRow[]) {
      const checklistPhone = checklist.sender_phone_normalized.replace(/\D/g, "");
      const sameContact = phone.length > 0
        && (phone === checklistPhone
          || phone.endsWith(checklistPhone)
          || checklistPhone.endsWith(phone));
      if (!sameContact) continue;
      const evaluation = await evaluateChecklistForUser(supabase, checklist);
      const justCompleted = evaluation.complete && !checklist.completed_at;
      await syncChecklistCompletedAt(supabase, checklist, evaluation);
      // Etapa 4: o momento "completou a documentação" avisa o
      // profissional por push (dedupe por checklist, nunca repete).
      if (justCompleted) {
        await dispatchPushEvent({
          userId,
          eventType: "checklist_completed",
          data: {
            clientName: checklist.sender_display_name,
            caseLabel: checklist.case_label,
          },
          dedupeKey: `checklist_completed:${checklist.id}`,
        });
      }
    }
  } catch (err) {
    console.warn("[extract-media-data] missing-docs checklists:", err);
  }
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const startTime = Date.now();
  let mediaFileId: string | undefined;
  let userId: string | undefined;

  try {
    const authHeader = req.headers.get("Authorization");
    // Chamada interna: segredo dedicado (trigger/Vault) ou service role atual.
    // Não depende mais da chave antiga guardada no Vault (rotação quebrava tudo).
    const isInternalCall = isInternalRequest(req.headers, {
      internalSecret: Deno.env.get("INTERNAL_FUNCTION_SECRET"),
      serviceRoleKey: SUPABASE_SERVICE_ROLE_KEY,
    });
    if (!isInternalCall && !authHeader?.startsWith("Bearer ")) throw new Error("Não autenticado");
    let jwtUser: { id: string } | null = null;
    if (!isInternalCall) {
      const anonClient = createClient(
        SUPABASE_URL,
        Deno.env.get("SUPABASE_ANON_KEY")!,
        { global: { headers: { Authorization: authHeader } } }
      );
      const { data: { user }, error: authError } = await anonClient.auth.getUser();
      if (authError || !user) throw new Error("Não autenticado");
      jwtUser = { id: user.id };
    }

    const body = await req.json().catch(() => ({}));
    mediaFileId = body.media_file_id as string | undefined;
    // user_id sempre do JWT quando a chamada vem do browser; trigger interno (service role) usa o body.
    userId = jwtUser?.id ?? (body.user_id as string | undefined);
    if (!mediaFileId) throw new Error("media_file_id é obrigatório");
    if (!userId) throw new Error("Não autenticado");

    const { data: settings } = await supabase
      .from("user_settings")
      .select("ai_extraction_enabled")
      .eq("user_id", userId)
      .maybeSingle();

    if (!settings?.ai_extraction_enabled) {
      return new Response(
        JSON.stringify({ success: true, skipped: true, reason: "ai_extraction_disabled" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const planCheck = await checkPlanAllowsExtraction(userId);
    if (!planCheck.allowed) {
      const message = planBlockMessage(
        planCheck.reason_code,
        planCheck.used_count,
        planCheck.limit_count,
      );
      await markExtractionFailed(mediaFileId, userId, message);
      return new Response(
        JSON.stringify({ success: true, skipped: true, reason: planCheck.reason_code, message }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { data: media, error: mediaError } = await supabase
      .from("media_files")
      .select("*")
      .eq("id", mediaFileId)
      .eq("user_id", userId)
      .maybeSingle();

    if (mediaError || !media) throw new Error("Arquivo não encontrado");
    if (media.status !== "completed") throw new Error("Arquivo ainda não está completed");
    if (!media.google_drive_file_id) throw new Error("Arquivo sem google_drive_file_id");

    const { data: existing } = await supabase
      .from("media_extractions")
      .select("extraction_status")
      .eq("media_file_id", mediaFileId)
      .maybeSingle();

    if (existing?.extraction_status === "completed" || existing?.extraction_status === "processing") {
      return new Response(
        JSON.stringify({ success: true, message: "Extração já processada ou em andamento" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    await supabase.from("media_extractions").upsert({
      media_file_id: mediaFileId,
      user_id: userId,
      extraction_status: "processing",
      error_message: null,
    }, { onConflict: "media_file_id" });

    await supabase.from("media_files").update({ extraction_status: "processing" }).eq("id", mediaFileId);

    const fileType = (media.file_type as string) || "document";
    const mimeType = (media.mime_type as string) || "application/octet-stream";

    if (!isSupportedForClassification(fileType, mimeType)) {
      const now = new Date().toISOString();
      await supabase.from("media_extractions").update({
        document_category: null,
        extraction_status: "not_applicable",
        error_message: null,
        processed_at: now,
      }).eq("media_file_id", mediaFileId);
      await supabase.from("media_files").update({
        document_category: null,
        extraction_status: "not_applicable",
      }).eq("id", mediaFileId);
      await invokeOrganizeMedia(mediaFileId, userId);
      return new Response(
        JSON.stringify({ success: true, skipped: true, reason: "unsupported_media_type" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const googleToken = await getGoogleAccessTokenForMedia(supabase, media as MediaFileRow);
    const { buffer, mimeType: driveMimeType } = await downloadGoogleDriveFile(
      googleToken,
      media.google_drive_file_id as string,
    );

    const classification = await classifyDocument(buffer, driveMimeType || mimeType);
    const finalStatus = classification.confidence_score >= CONFIDENCE_THRESHOLD
      ? "completed"
      : "low_confidence";
    const now = new Date().toISOString();

    await supabase.from("media_extractions").update({
      document_category: classification.document_category,
      confidence_score: classification.confidence_score,
      extracted_fields: classification.extracted_fields,
      extraction_status: finalStatus,
      error_message: null,
      model_used: classification.model_used,
      ai_input_tokens: classification.input_tokens ?? null,
      ai_output_tokens: classification.output_tokens ?? null,
      processed_at: now,
    }).eq("media_file_id", mediaFileId);

    await supabase.from("media_files").update({
      document_category: classification.document_category,
      extraction_status: finalStatus,
    }).eq("id", mediaFileId);

    await invokeOrganizeMedia(mediaFileId, userId);
    await updateMissingDocsChecklists(
      userId,
      (media as { sender_phone?: string | null }).sender_phone,
    );

    const { error: incrementError } = await supabase.rpc("increment_extractions_used", {
      p_user_id: userId,
    });
    if (incrementError) {
      console.warn("[extract-media-data] increment_extractions_used:", incrementError);
    }

    return new Response(
      JSON.stringify({
        success: true,
        media_file_id: mediaFileId,
        document_category: classification.document_category,
        confidence_score: classification.confidence_score,
        extraction_status: finalStatus,
        duration_ms: Date.now() - startTime,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("[extract-media-data] ERROR:", err);
    if (mediaFileId && userId) {
      await markExtractionFailed(mediaFileId, userId, String(err));
    }
    return new Response(
      JSON.stringify({ success: false, message: String(err) }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 },
    );
  } finally {
    console.log(`[extract-media-data] END (${Date.now() - startTime}ms)`);
  }
});
