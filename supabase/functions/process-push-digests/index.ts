/**
 * process-push-digests — resumo diário de pendências por push (Etapa 4).
 *
 * Cron pg_cron 12:00 UTC (09:00 America/Sao_Paulo), migration 048.
 * Só avisa quem tem push_notifications_enabled + preferência de resumo
 * diário + missing_docs_enabled ligados E pendência real de documento.
 * Sem pendência = nenhum push. Um aviso por dia (dedupe por data).
 * Nada é enviado ao cliente final: o aviso é só para o profissional.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { isInternalRequest } from "../_shared/internalAuth.ts";
import { dispatchPushEvent } from "../_shared/pushDispatch.ts";
import { saoPauloDateKey } from "../_shared/pushNotifications.ts";
import {
  evaluateChecklistForUser,
  syncChecklistCompletedAt,
  type ChecklistRow,
} from "../_shared/checklistReminder.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  const json = (payload: unknown, status = 200) =>
    new Response(JSON.stringify(payload), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const isInternal = isInternalRequest(req.headers, {
      internalSecret: Deno.env.get("INTERNAL_FUNCTION_SECRET"),
      serviceRoleKey: SUPABASE_SERVICE_ROLE_KEY,
    });
    if (!isInternal) return json({ error: "Não autorizado" }, 401);

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const { data: settingsRows, error: settingsError } = await admin
      .from("user_settings")
      .select("user_id")
      .eq("push_notifications_enabled", true)
      .eq("push_pref_missing_docs_daily", true)
      .eq("missing_docs_enabled", true);
    if (settingsError) throw settingsError;

    const dateKey = saoPauloDateKey();
    let usersChecked = 0;
    let digestsSent = 0;
    let usersWithoutPending = 0;

    for (const row of settingsRows ?? []) {
      const userId = row.user_id as string;
      usersChecked++;
      try {
        const { data: checklists } = await admin
          .from("contact_document_checklists")
          .select("*")
          .eq("user_id", userId)
          .is("completed_at", null);

        let pendingClients = 0;
        let pendingItems = 0;
        for (const checklist of (checklists ?? []) as ChecklistRow[]) {
          const evaluation = await evaluateChecklistForUser(admin, checklist);
          await syncChecklistCompletedAt(admin, checklist, evaluation);
          if (evaluation.missingItems.length > 0) {
            pendingClients++;
            pendingItems += evaluation.missingItems.length;
          }
        }

        if (pendingItems === 0) {
          usersWithoutPending++;
          continue;
        }

        await dispatchPushEvent({
          userId,
          eventType: "missing_docs_daily",
          data: { pendingClients, pendingItems },
          dedupeKey: `missing_docs_daily:${userId}:${dateKey}`,
        });
        digestsSent++;
      } catch (err) {
        console.warn("[process-push-digests] user error:", err);
      }
    }

    return json({ usersChecked, digestsSent, usersWithoutPending, dateKey });
  } catch (err) {
    console.error("[process-push-digests] ERROR:", err);
    return json({ error: "Erro interno" }, 500);
  }
});
