// Preços Stripe dos planos SwiftWapDrive (usados no Signup e em
// Configurações, para assinar novamente após o fim do teste grátis).
// Manter sincronizado com ALLOWED_PRICE_IDS em
// supabase/functions/create-checkout-session e com PRICE_TO_PLAN em
// supabase/functions/stripe-webhook.

export const PLAN_PRICE_IDS = {
  starter: "price_1TowAG2336EUtQc3XOUqbXYo",
  professional: "price_1TowAo2336EUtQc3Jo0m1Ljj",
  scale: "price_1TowBP2336EUtQc3vXH7GFWz",
} as const;

export type PlanSlug = keyof typeof PLAN_PRICE_IDS;

// Preço do arquivo excedente (fora do limite do plano), em reais.
// Ajustado de R$ 0,25 para R$ 0,50 em 2026-12-07: a R$ 0,25 o excedente
// era mais barato que o arquivo incluso em todos os planos e anulava
// o motivo de subir de plano (ex.: Profissional + excedente até 600
// arquivos saía R$ 197, menos que os R$ 247 do Scale). Manter
// sincronizado com: overage_price_cents em plan_definitions, o preço
// medido no Stripe (STRIPE_OVERAGE_PRICE_ID), o README e as mensagens
// em process-media. Ver doc/analise-precos-planos.md.
export const OVERAGE_PRICE_PER_FILE_BRL = 0.5;
