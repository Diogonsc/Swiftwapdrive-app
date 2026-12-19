/**
 * Etapa 5 — pacote escritório: cobrança de honorário por cliente
 * (lógica pura). Convenções herdadas da régua de cobrança: valor
 * sempre em centavos, telefone em dígitos. Pagamento centralizado no Stripe
 * (link gerado pela integração quando configurada); o modo manual é fallback: o profissional registra o Pix copia-e-cola ou o
 * link que ele mesmo gerou e dá baixa manualmente. Nada é enviado
 * ao cliente final por aqui.
 */

export type ChargeStoredStatus = "pending" | "paid" | "cancelled";
export type ChargeEffectiveStatus = ChargeStoredStatus | "overdue";

export interface ClientCharge {
  id: string;
  contact_phone_normalized: string;
  client_name: string;
  description: string;
  amount_cents: number;
  /** YYYY-MM-DD */
  due_date: string;
  status: ChargeStoredStatus;
  pix_copy_paste: string | null;
  payment_link: string | null;
  paid_source: "manual" | "stripe_webhook" | null;
  stripe_checkout_session_id?: string | null;
  paid_at: string | null;
  created_at: string;
}

/** Data de hoje (YYYY-MM-DD) em America/Sao_Paulo. */
export function todayKeySaoPaulo(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** "Vencida" é derivada: pendente com vencimento antes de hoje. */
export function effectiveChargeStatus(
  charge: Pick<ClientCharge, "status" | "due_date">,
  todayKey: string = todayKeySaoPaulo(),
): ChargeEffectiveStatus {
  if (charge.status === "pending" && charge.due_date < todayKey) return "overdue";
  return charge.status;
}

/** Dias até o vencimento (negativo = vencida há N dias). */
export function daysUntilDue(dueDate: string, todayKey: string = todayKeySaoPaulo()): number {
  const due = Date.parse(`${dueDate}T12:00:00Z`);
  const today = Date.parse(`${todayKey}T12:00:00Z`);
  if (Number.isNaN(due) || Number.isNaN(today)) return 0;
  return Math.round((due - today) / 86_400_000);
}

export interface BillingSummary {
  /** Pendente + vencida (a receber). */
  openCount: number;
  openCents: number;
  overdueCount: number;
  overdueCents: number;
  /** Vence nos próximos 7 dias (inclui hoje). */
  dueSoonCount: number;
  dueSoonCents: number;
  /** Baixado no mês corrente (paid_at). */
  paidThisMonthCount: number;
  paidThisMonthCents: number;
}

export function summarizeCharges(
  charges: ClientCharge[],
  todayKey: string = todayKeySaoPaulo(),
): BillingSummary {
  const summary: BillingSummary = {
    openCount: 0,
    openCents: 0,
    overdueCount: 0,
    overdueCents: 0,
    dueSoonCount: 0,
    dueSoonCents: 0,
    paidThisMonthCount: 0,
    paidThisMonthCents: 0,
  };
  const monthKey = todayKey.slice(0, 7);
  for (const charge of charges) {
    const status = effectiveChargeStatus(charge, todayKey);
    if (status === "pending" || status === "overdue") {
      summary.openCount += 1;
      summary.openCents += charge.amount_cents;
      if (status === "overdue") {
        summary.overdueCount += 1;
        summary.overdueCents += charge.amount_cents;
      } else if (daysUntilDue(charge.due_date, todayKey) <= 7) {
        summary.dueSoonCount += 1;
        summary.dueSoonCents += charge.amount_cents;
      }
    } else if (status === "paid" && charge.paid_at) {
      // paid_at em UTC pode virar o mês na borda; aceitável p/ resumo.
      if (charge.paid_at.slice(0, 7) === monthKey) {
        summary.paidThisMonthCount += 1;
        summary.paidThisMonthCents += charge.amount_cents;
      }
    }
  }
  return summary;
}

/**
 * Converte valor digitado em centavos. Aceita pt-BR ("1.500,50",
 * "1500,50", "R$ 97") e decimal simples ("1500.50"). Retorna null
 * para vazio/inválido/zero/negativo.
 */
export function parseAmountToCents(raw: string): number | null {
  const cleaned = raw.replace(/[R$\s]/g, "");
  if (!cleaned) return null;
  let normalized: string;
  if (cleaned.includes(",")) {
    // Vírgula é o decimal; pontos são separador de milhar.
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else {
    normalized = cleaned;
  }
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  return cents > 0 ? cents : null;
}

export function formatCentsBRL(cents: number, locale = "pt-BR"): string {
  return (cents / 100).toLocaleString(locale, {
    style: "currency",
    currency: "BRL",
  });
}

/** Link de pagamento só http(s) — nunca javascript:/data:. */
export function isSafePaymentLink(raw: string): boolean {
  try {
    const url = new URL(raw.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/** Ordena: vencidas, pendentes por vencimento, pagas/canceladas recentes. */
export function sortCharges(
  charges: ClientCharge[],
  todayKey: string = todayKeySaoPaulo(),
): ClientCharge[] {
  const rank = (charge: ClientCharge): number => {
    const status = effectiveChargeStatus(charge, todayKey);
    if (status === "overdue") return 0;
    if (status === "pending") return 1;
    if (status === "paid") return 2;
    return 3;
  };
  return [...charges].sort((a, b) => {
    const byRank = rank(a) - rank(b);
    if (byRank !== 0) return byRank;
    if (rank(a) <= 1) return a.due_date.localeCompare(b.due_date);
    return (b.paid_at ?? b.created_at).localeCompare(a.paid_at ?? a.created_at);
  });
}
