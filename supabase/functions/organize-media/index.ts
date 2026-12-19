/**
 * organize-media — Etapa 1: classificação visível no Drive.
 * Renomeia (data_tipo_cliente.ext) e move o documento classificado para
 * Clientes/<nome>/Documentos, atrás da flag organizer_enabled (default off).
 * Confiança < 0,7 -> Clientes/<nome>/A revisar (pending_review, sem renomear);
 * not_applicable -> Clientes/<nome>/Áudios ou Outros. Nada fica na árvore
 * antiga: ela pode estar na lixeira/duplicada e o arquivo "some" no Drive
 * (bug 2026-12-19).
 * Confirmação humana: body.confirmed_category organiza com a categoria dada.
 */
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { isInternalRequest } from "../_shared/internalAuth.ts";
import { dispatchPushEvent } from "../_shared/pushDispatch.ts";
import {
  buildOrganizedFileName,
  clientFolderPath,
  decideOrganization,
  normalizePhone,
  notApplicableSubfolder,
  reviewFolderPath,
  type OrganizerNamePattern,
} from "../_shared/organizer.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

async function googleToken(userId: string, accountId: string | null): Promise<{ token: string; rootPath: string; accountId: string | null }> {
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  if (!clientId || !clientSecret) throw new Error("GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET não configurados.");

  let query = supabase.from("google_drive_accounts").select("*").eq("user_id", userId);
  query = accountId ? query.eq("id", accountId) : query.eq("status", "connected").order("created_at").limit(1);
  const { data: account } = await query.maybeSingle();

  let accessToken: string | null;
  let refreshToken: string | null;
  let expiresAt: string | null;
  let rootPath = "/SwiftWapDrive";
  let legacy = false;

  if (account) {
    accessToken = account.access_token;
    refreshToken = account.refresh_token;
    expiresAt = account.token_expires_at;
    rootPath = account.root_folder_path || rootPath;
  } else {
    const { data: conn } = await supabase.from("connections")
      .select("google_access_token, google_refresh_token, google_token_expires_at, google_root_folder")
      .eq("user_id", userId).maybeSingle();
    if (!conn) throw new Error("Google Drive não conectado.");
    legacy = true;
    accessToken = conn.google_access_token;
    refreshToken = conn.google_refresh_token;
    expiresAt = conn.google_token_expires_at;
    rootPath = conn.google_root_folder || rootPath;
  }

  const shouldRefresh = !accessToken ||
    (expiresAt && new Date(expiresAt).getTime() - Date.now() < 5 * 60 * 1000);
  if (shouldRefresh) {
    if (!refreshToken) throw new Error("Refresh token do Google não disponível. Reconecte o Drive.");
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId, client_secret: clientSecret,
        refresh_token: refreshToken, grant_type: "refresh_token",
      }),
    });
    if (!res.ok) throw new Error("Falha ao renovar token do Google. Reconecte o Drive.");
    const refreshed = await res.json();
    accessToken = refreshed.access_token;
    const newExpiry = new Date(Date.now() + refreshed.expires_in * 1000).toISOString();
    if (legacy) {
      await supabase.from("connections")
        .update({ google_access_token: accessToken, google_token_expires_at: newExpiry })
        .eq("user_id", userId);
    } else if (account) {
      await supabase.from("google_drive_accounts")
        .update({ access_token: accessToken, token_expires_at: newExpiry })
        .eq("id", account.id);
    }
  }
  return { token: accessToken as string, rootPath, accountId: account?.id ?? null };
}

async function findFolder(token: string, name: string, parentId: string): Promise<string | null> {
  const q = `name='${name.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and '${parentId}' in parents and trashed=false`;
  const list = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return (await list.json())?.files?.[0]?.id ?? null;
}

async function ensureFolder(token: string, name: string, parentId: string): Promise<string> {
  const existing = await findFolder(token, name, parentId);
  if (existing) return existing;
  // Chamadas paralelas (vários arquivos juntos) criavam pastas duplicadas
  // com o mesmo nome: espera curta e rebusca antes de criar, igual ao
  // process-media. Resgate de 2026-12-19 gerou duas "A revisar".
  await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 300) + 100));
  const afterDelay = await findFolder(token, name, parentId);
  if (afterDelay) return afterDelay;
  const create = await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", parents: [parentId] }),
  });
  const json = await create.json();
  if (!create.ok || !json?.id) {
    const retry = await findFolder(token, name, parentId);
    if (retry) return retry;
    throw new Error(`Erro ao criar pasta no Drive: ${json?.error?.message || create.status}`);
  }
  return json.id;
}

async function logOrganization(row: Record<string, unknown>) {
  await supabase.from("media_organization_log").insert(row);
}

/**
 * Garante raiz + Clientes/<nome>/<subpasta> buscando por nome com
 * trashed=false (nunca confia em cache), grava cada nível no
 * drive_folder_cache e corrige root_folder_id para a pasta raiz real.
 */
async function ensureClientSubfolder(args: {
  token: string; rootPath: string; userId: string;
  accountId: string | null; folderParts: string[];
}): Promise<string> {
  const rootName = args.rootPath.replace(/^\/+|\/+$/g, "") || "SwiftWapDrive";
  let parentId = "root";
  let currentPath = "";
  for (const part of [rootName, ...args.folderParts]) {
    parentId = await ensureFolder(args.token, part, parentId);
    currentPath = currentPath ? `${currentPath}/${part}` : `/${part}`;
    await supabase.from("drive_folder_cache").upsert({
      user_id: args.userId,
      google_account_id: args.accountId ?? "legacy",
      folder_path: currentPath,
      folder_id: parentId,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,google_account_id,folder_path" });
    if (currentPath === `/${rootName}` && args.accountId) {
      await supabase.from("google_drive_accounts")
        .update({ root_folder_id: parentId }).eq("id", args.accountId);
    }
  }
  return parentId;
}

async function moveDriveFile(args: {
  token: string; fileId: string; oldFolderId: string | null;
  newFolderId: string; newName?: string;
}): Promise<void> {
  const params = new URLSearchParams({ addParents: args.newFolderId, fields: "id,name,parents" });
  if (args.oldFolderId && args.oldFolderId !== args.newFolderId) {
    params.set("removeParents", args.oldFolderId);
  }
  const patch = await fetch(
    `https://www.googleapis.com/drive/v3/files/${args.fileId}?${params}`,
    {
      method: "PATCH",
      headers: { Authorization: `Bearer ${args.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args.newName ? { name: args.newName } : {}),
    },
  );
  const patchJson = await patch.json();
  if (!patch.ok) throw new Error(`Erro ao organizar no Drive: ${patchJson?.error?.message || patch.status}`);
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  let mediaFileId: string | undefined;
  let userId: string | undefined;
  try {
    const authHeader = req.headers.get("Authorization");
    const isInternal = isInternalRequest(req.headers, {
      internalSecret: Deno.env.get("INTERNAL_FUNCTION_SECRET"),
      serviceRoleKey: SERVICE_KEY,
    });
    if (!isInternal && !authHeader?.startsWith("Bearer ")) throw new Error("Não autenticado");
    let jwtUserId: string | null = null;
    if (!isInternal) {
      const anon = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_ANON_KEY")!, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: { user }, error } = await anon.auth.getUser();
      if (error || !user) throw new Error("Não autenticado");
      jwtUserId = user.id;
    }

    const body = await req.json().catch(() => ({}));
    mediaFileId = body.media_file_id as string | undefined;
    userId = jwtUserId ?? (body.user_id as string | undefined);
    const confirmedCategory = body.confirmed_category as string | undefined;
    if (!mediaFileId || !userId) throw new Error("media_file_id é obrigatório");

    const { data: settings } = await supabase.from("user_settings")
      .select("organizer_enabled, organizer_name_pattern").eq("user_id", userId).maybeSingle();
    if (!settings?.organizer_enabled) return json({ success: true, skipped: true, reason: "organizer_disabled" });

    const { data: media } = await supabase.from("media_files").select("*")
      .eq("id", mediaFileId).eq("user_id", userId).maybeSingle();
    if (!media) throw new Error("Arquivo não encontrado");
    if (!media.google_drive_file_id) throw new Error("Arquivo sem google_drive_file_id");

    const { data: extraction } = await supabase.from("media_extractions")
      .select("document_category, confidence_score, extraction_status")
      .eq("media_file_id", mediaFileId).maybeSingle();

    const category = confirmedCategory ?? extraction?.document_category ?? media.document_category;
    const confidence = confirmedCategory ? 1 : extraction?.confidence_score;
    const isNotApplicable = !confirmedCategory &&
      (extraction?.extraction_status === "not_applicable" ||
       media.extraction_status === "not_applicable");
    const alreadyOrganized = media.organizer_status === "organized" && !confirmedCategory;
    const decision = alreadyOrganized
      ? "skip"
      : isNotApplicable
        ? "not_applicable"
        : decideOrganization({
            organizerEnabled: true,
            confidenceScore: confidence,
            alreadyOrganized: false,
          });

    if (decision === "skip") return json({ success: true, skipped: true, reason: "already_organized" });

    // Cliente nomeado: contacts.display_name > sender_name > telefone.
    const phone = normalizePhone(media.sender_phone);
    let clientName = (media.sender_name as string | null)?.trim() || phone || "Cliente";
    if (phone) {
      const { data: contact } = await supabase.from("contacts").select("display_name")
        .eq("user_id", userId).eq("sender_phone_normalized", phone).maybeSingle();
      if (contact?.display_name) clientName = contact.display_name;
    }

    const folderParts = decision === "pending_review"
      ? reviewFolderPath(clientName)
      : decision === "not_applicable"
        ? clientFolderPath(clientName, notApplicableSubfolder({
            fileType: media.file_type, mimeType: media.mime_type, fileName: media.file_name,
          }))
        : clientFolderPath(clientName);

    const { token, rootPath, accountId } = await googleToken(userId, media.google_drive_account_id);
    const parentId = await ensureClientSubfolder({
      token, rootPath, userId, accountId, folderParts,
    });
    const oldFolderId = media.google_drive_folder_id as string | null;

    if (decision === "pending_review") {
      // Move para A revisar sem renomear; confirmar na fila depois move
      // para Documentos com nome padrão (confirmed_category).
      if (oldFolderId !== parentId) {
        await moveDriveFile({ token, fileId: media.google_drive_file_id, oldFolderId, newFolderId: parentId });
      }
      await supabase.from("media_files").update({
        organizer_status: "pending_review", google_drive_folder_id: parentId,
      }).eq("id", mediaFileId);
      await logOrganization({
        media_file_id: mediaFileId, user_id: userId, status: "pending_review",
        document_category: category, confidence_score: confidence,
        old_file_name: media.file_name, new_file_name: media.file_name,
        old_folder_id: oldFolderId, new_folder_id: parentId,
      });
      // Etapa 4: aviso push ao profissional (flag/pref/cooldown no send-push).
      await dispatchPushEvent({
        userId,
        eventType: "review_queue",
        data: { clientName, fileName: media.file_name },
      });
      return json({ success: true, organizer_status: "pending_review", folder_id: parentId });
    }

    if (decision === "not_applicable") {
      if (oldFolderId !== parentId) {
        await moveDriveFile({ token, fileId: media.google_drive_file_id, oldFolderId, newFolderId: parentId });
      }
      await supabase.from("media_files").update({
        google_drive_folder_id: parentId,
        organizer_status: "organized",
        organized_at: new Date().toISOString(),
      }).eq("id", mediaFileId);
      await logOrganization({
        media_file_id: mediaFileId, user_id: userId, status: "organized",
        document_category: category, confidence_score: confidence,
        old_file_name: media.file_name, new_file_name: media.file_name,
        old_folder_id: oldFolderId, new_folder_id: parentId,
      });
      await dispatchPushEvent({
        userId,
        eventType: "new_document",
        data: { clientName, fileName: media.file_name },
      });
      return json({ success: true, organizer_status: "organized", folder_id: parentId });
    }

    const newName = buildOrganizedFileName({
      receivedAt: media.received_at,
      category,
      clientName,
      originalFileName: media.file_name,
      mimeType: media.mime_type,
      pattern: (settings.organizer_name_pattern as OrganizerNamePattern) || "date_type_client",
    });

    await moveDriveFile({
      token, fileId: media.google_drive_file_id, oldFolderId, newFolderId: parentId, newName,
    });

    if (confirmedCategory) {
      await supabase.from("media_extractions").update({
        document_category: confirmedCategory, extraction_status: "completed",
      }).eq("media_file_id", mediaFileId);
    }
    await supabase.from("media_files").update({
      file_name: newName,
      google_drive_folder_id: parentId,
      document_category: category,
      organizer_status: "organized",
      organized_at: new Date().toISOString(),
    }).eq("id", mediaFileId);
    await logOrganization({
      media_file_id: mediaFileId, user_id: userId, status: "organized",
      document_category: category, confidence_score: confidence,
      old_file_name: media.file_name, new_file_name: newName,
      old_folder_id: oldFolderId, new_folder_id: parentId,
    });

    // Confirmação humana na fila: o profissional já está no painel,
    // não precisa de push. Documento novo organizado avisa (agrupado).
    if (!confirmedCategory) {
      await dispatchPushEvent({
        userId,
        eventType: "new_document",
        data: { clientName, fileName: newName },
      });
    }

    return json({ success: true, organizer_status: "organized", new_file_name: newName, folder_id: parentId });
  } catch (err) {
    console.error("[organize-media] ERROR:", err);
    if (mediaFileId && userId) {
      await supabase.from("media_files").update({ organizer_status: "failed" }).eq("id", mediaFileId);
      await logOrganization({
        media_file_id: mediaFileId, user_id: userId, status: "failed", error_message: String(err),
      }).catch(() => undefined);
    }
    return json({ success: false, message: String(err) }, 500);
  }
});
