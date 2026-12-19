import { describe, expect, it } from "vitest";
import {
  buildPushMessage,
  isPushEventType,
  normalizePushLanguage,
  PUSH_COOLDOWN_MS,
  PUSH_PREF_COLUMN,
  saoPauloDateKey,
  shouldSuppressForCooldown,
} from "../../supabase/functions/_shared/pushNotifications";

describe("push PWA (Etapa 4)", () => {
  it("reconhece os tipos de evento e mapeia a preferência", () => {
    expect(isPushEventType("new_document")).toBe(true);
    expect(isPushEventType("checklist_completed")).toBe(true);
    expect(isPushEventType("whatsapp_pago")).toBe(false);
    expect(PUSH_PREF_COLUMN.new_document).toBe("push_pref_new_documents");
    expect(PUSH_PREF_COLUMN.missing_docs_daily).toBe("push_pref_missing_docs_daily");
    expect(isPushEventType("billing_due")).toBe(true);
    expect(PUSH_PREF_COLUMN.billing_due).toBe("push_pref_billing");
    expect(PUSH_PREF_COLUMN.test).toBeNull();
  });

  it("agrupa documento novo e revisão com cooldown, sem segurar checklist completo", () => {
    const now = new Date("2026-12-19T21:00:00.000Z");
    expect(
      shouldSuppressForCooldown({
        eventType: "new_document",
        lastSentAt: "2026-12-19T20:55:00.000Z",
        now,
      }),
    ).toBe(true);
    expect(
      shouldSuppressForCooldown({
        eventType: "new_document",
        lastSentAt: "2026-12-19T20:40:00.000Z",
        now,
      }),
    ).toBe(false);
    expect(
      shouldSuppressForCooldown({
        eventType: "checklist_completed",
        lastSentAt: "2026-12-19T20:59:00.000Z",
        now,
      }),
    ).toBe(false);
    expect(PUSH_COOLDOWN_MS.new_document).toBeGreaterThan(0);
    expect(shouldSuppressForCooldown({ eventType: "new_document", lastSentAt: null, now })).toBe(false);
  });

  it("monta textos PT-BR e EN sem conteúdo do documento", () => {
    const pt = buildPushMessage("new_document", "pt-BR", { clientName: "João Silva" });
    expect(pt.title).toContain("João Silva");
    expect(pt.url).toBe("/clients");
    expect(pt.tag).toBe("swiftwapdrive-new-document");

    const grouped = buildPushMessage("new_document", "pt-BR", { groupedCount: 5 });
    expect(grouped.title).toContain("5");

    const en = buildPushMessage("checklist_completed", "en", {
      clientName: "João Silva",
      caseLabel: "Case 123",
    });
    expect(en.title).toBe("Documentation complete");
    expect(en.body).toContain("Case 123");
    expect(en.renotify).toBe(true);

    const daily = buildPushMessage("missing_docs_daily", "pt-BR", {
      pendingClients: 2,
      pendingItems: 3,
    });
    expect(daily.body).toContain("3");
    expect(daily.body).toContain("2");
  });

  it("normaliza idioma e gera a chave de data do resumo diário", () => {
    expect(normalizePushLanguage("en-US")).toBe("en");
    expect(normalizePushLanguage("pt-BR")).toBe("pt-BR");
    expect(normalizePushLanguage(null)).toBe("pt-BR");
    // 2026-12-20T01:00Z ainda é 2026-12-19 em São Paulo (UTC-3).
    expect(saoPauloDateKey(new Date("2026-12-20T01:00:00.000Z"))).toBe("2026-12-19");
  });
  it("monta resumo de cobrança vencida/vencendo (Etapa 5)", () => {
    const pt = buildPushMessage("billing_due", "pt-BR", { overdueCount: 2, dueSoonCount: 1 });
    expect(pt.body).toContain("2 vencida(s)");
    expect(pt.body).toContain("1 vencendo");
    expect(pt.url).toBe("/clients");
    const en = buildPushMessage("billing_due", "en", { overdueCount: 0, dueSoonCount: 3 });
    expect(en.body).toContain("0 overdue");
  });

});
