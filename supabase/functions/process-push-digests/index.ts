/**
 * process-push-digests — resumo diário de pendências por push
 * (Etapa 4 documentos faltantes + Etapa 5 cobranças).
 *
 * Cron pg_cron 12:00 UTC (09:00 America/Sao_Paulo), migration 048.
 * Só avisa quem tem push_notifications_enabled + a preferência do
 * tipo + a flag do módulo ligadas E pendência real. Sem pendência =
 * nenhum push. Um aviso por dia por tipo (dedupe por data).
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

interface DigestSettingsRow {
  user_id: string;
  push_pref_missing_docs_daily: boolean | null;
  missing_docs_enabled: boolean | null;
  push_pref_billing: boolean | null;
  pacote_escritorio_enabled: boolean | null;
}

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

    // Colunas da Etapa 5 podem não existir antes da migration 049:
    // nesse caso, degrada para só o resumo de documentos.
    let settingsRows: DigestSettingsRow[] = [];
    const withBilling = await admin
      .from("user_settings")
      .select(
        "user_id, push_pref_missing_docs_daily, missing_docs_enabled, push_pref_billing, pacote_escritorio_enabled",
      )
      .eq("push_notifications_enabled", true);
    if (!withBilling.error) {
      settingsRows = (withBilling.data ?? []) as DigestSettingsRow[];
    } else {
      const fallback = await admin
        .from("user_settings")
        .select("user_id, push_pref_missing_docs_daily, missing_docs_enabled")
        .eq("push_notifications_enabled", true);
      if (fallback.error) throw fallback.error;
      settingsRows = ((fallback.data ?? []) as Record<string, unknown>[]).map((row) => ({
        user_id: row.user_id as string,
        push_pref_missing_docs_daily: row.push_pref_missing_docs_daily as boolean | null,
        missing_docs_enabled: row.missing_docs_enabled as boolean | null,
        push_pref_billing: null,
        pacote_escritorio_enabled: null,
      }));
    }

    const dateKey = saoPauloDateKey();
    let usersChecked = 0;
    let digestsSent = 0;
    let billingDigestsSent = 0;
    let usersWithoutPending = 0;

    for (const row of settingsRows) {
      const userId = row.user_id;
      usersChecked++;
      let sentSomething = false;
      try {
        // Etapa 4: documentos faltantes.
        if (row.push_pref_missing_docs_daily && row.missing_docs_enabled) {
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

          if (pendingItems > 0) {
            await dispatchPushEvent({
              userId,
              eventType: "missing_docs_daily",
              data: { pendingClients, pendingItems },
              dedupeKey: `missing_docs_daily:${userId}:${dateKey}`,
            });
            digestsSent++;
            sentSomething = true;
          }
        }

        // Etapa 5: cobranças vencidas ou vencendo em até 3 dias.
        if (row.push_pref_billing && row.pacote_escritorio_enabled) {
          const limit = new Date(`${dateKey}T12:00:00Z`);
          limit.setUTCDate(limit.getUTCDate() + 3);
          const limitKey = limit.toISOString().slice(0, 10);
          const { data: charges } = await admin
            .from("client_charges")
            .select("due_date")
            .eq("user_id", userId)
            .eq("status", "pending")
            .lte("due_date", limitKey);

          let overdueCount = 0;
          let dueSoonCount = 0;
          for (const charge of charges ?? []) {
            if ((charge.due_date as string) < dateKey) overdueCount++;
            else dueSoonCount++;
          }
          if (overdueCount + dueSoonCount > 0) {
            await dispatchPushEvent({
              userId,
              eventType: "billing_due",
              data: { overdueCount, dueSoonCount },
              dedupeKey: `billing_due:${userId}:${dateKey}`,
            });
            billingDigestsSent++;
            sentSomething = true;
          }
        }

        if (!sentSomething) usersWithoutPending++;
      } catch (err) {
        console.warn("[process-push-digests] user error:", err);
      }
    }

    return json({ usersChecked, digestsSent, billingDigestsSent, usersWithoutPending, dateKey });
  } catch (err) {
    console.error("[process-push-digests] ERROR:", err);
    return json({ error: "Erro interno" }, 500);
  }
});
