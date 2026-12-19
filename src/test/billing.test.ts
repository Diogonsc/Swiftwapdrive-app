import { describe, expect, it } from "vitest";
import {
  daysUntilDue,
  effectiveChargeStatus,
  formatCentsBRL,
  isSafePaymentLink,
  parseAmountToCents,
  sortCharges,
  summarizeCharges,
  type ClientCharge,
} from "@/lib/billing";

function charge(partial: Partial<ClientCharge>): ClientCharge {
  return {
    id: Math.random().toString(36).slice(2),
    contact_phone_normalized: "5521999990001",
    client_name: "Maria Clara Souza",
    description: "Honorários",
    amount_cents: 150000,
    due_date: "2026-12-20",
    status: "pending",
    pix_copy_paste: null,
    payment_link: null,
    paid_source: null,
    paid_at: null,
    created_at: "2026-12-19T12:00:00.000Z",
    ...partial,
  };
}

describe("pacote escritório (Etapa 5)", () => {
  it("vencida é derivada de pendente + vencimento passado", () => {
    const today = "2026-12-19";
    expect(effectiveChargeStatus(charge({ due_date: "2026-12-18" }), today)).toBe("overdue");
    expect(effectiveChargeStatus(charge({ due_date: "2026-12-19" }), today)).toBe("pending");
    expect(effectiveChargeStatus(charge({ due_date: "2026-12-18", status: "paid" }), today)).toBe("paid");
    expect(daysUntilDue("2026-12-22", today)).toBe(3);
    expect(daysUntilDue("2026-12-17", today)).toBe(-2);
  });

  it("resume a receber, vencidas, vencendo e recebido no mês", () => {
    const today = "2026-12-19";
    const summary = summarizeCharges([
      charge({ amount_cents: 10000, due_date: "2026-12-10" }), // vencida
      charge({ amount_cents: 20000, due_date: "2026-12-25" }), // vence em 6 dias
      charge({ amount_cents: 30000, due_date: "2027-02-01" }), // longe
      charge({ amount_cents: 40000, status: "paid", paid_at: "2026-12-05T12:00:00.000Z" }),
      charge({ amount_cents: 50000, status: "paid", paid_at: "2026-11-05T12:00:00.000Z" }),
      charge({ amount_cents: 60000, status: "cancelled" }),
    ], today);
    expect(summary.openCount).toBe(3);
    expect(summary.openCents).toBe(60000);
    expect(summary.overdueCount).toBe(1);
    expect(summary.overdueCents).toBe(10000);
    expect(summary.dueSoonCount).toBe(1);
    expect(summary.dueSoonCents).toBe(20000);
    expect(summary.paidThisMonthCount).toBe(1);
    expect(summary.paidThisMonthCents).toBe(40000);
  });

  it("converte valor digitado pt-BR e decimal simples para centavos", () => {
    expect(parseAmountToCents("1.500,50")).toBe(150050);
    expect(parseAmountToCents("1500,50")).toBe(150050);
    expect(parseAmountToCents("R$ 97")).toBe(9700);
    expect(parseAmountToCents("1500.50")).toBe(150050);
    expect(parseAmountToCents("0")).toBeNull();
    expect(parseAmountToCents("-10")).toBeNull();
    expect(parseAmountToCents("abc")).toBeNull();
    expect(parseAmountToCents("")).toBeNull();
    expect(formatCentsBRL(150050)).toContain("1.500,50");
  });

  it("só aceita link de pagamento http(s)", () => {
    expect(isSafePaymentLink("https://checkout.stripe.com/c/pay/cs_test")).toBe(true);
    expect(isSafePaymentLink("javascript:alert(1)")).toBe(false);
    expect(isSafePaymentLink("não é link")).toBe(false);
  });

  it("ordena vencidas primeiro, depois pendentes por vencimento", () => {
    const today = "2026-12-19";
    const sorted = sortCharges([
      charge({ id: "paga", status: "paid", paid_at: "2026-12-18T12:00:00.000Z" }),
      charge({ id: "pendente-longe", due_date: "2027-01-10" }),
      charge({ id: "vencida", due_date: "2026-12-01" }),
      charge({ id: "pendente-perto", due_date: "2026-12-21" }),
    ], today);
    expect(sorted.map((c) => c.id)).toEqual([
      "vencida", "pendente-perto", "pendente-longe", "paga",
    ]);
  });
});
