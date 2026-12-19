/**
 * Etapa 4 — disparo interno de evento push para a função send-push.
 * Nunca lança: aviso push jamais pode quebrar o fluxo principal
 * (organizar, classificar, salvar no Drive).
 */
import type { PushEventData, PushEventType } from "./pushNotifications.ts";

export interface DispatchPushArgs {
  userId: string;
  eventType: PushEventType;
  data?: PushEventData;
  dedupeKey?: string;
  /** Título/corpo prontos (apenas fluxo legado pré-Etapa 4). */
  legacyTitle?: string;
  legacyBody?: string;
  legacyUrl?: string;
}

export async function dispatchPushEvent(args: DispatchPushArgs): Promise<void> {
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) return;
    const internalSecret = Deno.env.get("INTERNAL_FUNCTION_SECRET");
    await fetch(`${supabaseUrl}/functions/v1/send-push`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${serviceKey}`,
        ...(internalSecret ? { "x-internal-secret": internalSecret } : {}),
      },
      body: JSON.stringify({
        action: "event",
        userId: args.userId,
        eventType: args.eventType,
        data: args.data ?? {},
        dedupeKey: args.dedupeKey,
        title: args.legacyTitle,
        body: args.legacyBody,
        url: args.legacyUrl,
      }),
    });
  } catch (err) {
    console.warn("[pushDispatch] send-push:", err);
  }
}
