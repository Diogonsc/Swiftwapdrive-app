/**
 * Etapa 4 — regras puras do cancelamento self-service (Stripe
 * Customer Portal). O cliente gerencia/cancela a assinatura sozinho,
 * sem depender do suporte; os arquivos já salvos ficam no Google
 * Drive dele, sempre.
 */

export const BILLING_PORTAL_RETURN_URL =
  "https://www.swiftwapdrive.com/settings?tab=general";

/**
 * true quando o erro do Stripe indica que o Customer Portal ainda
 * não foi ativado/configurado no painel da conta (passo manual do
 * dono da conta em Stripe → Configurações → Faturamento → Portal
 * do cliente). Nesse caso o front mostra orientação, não erro cru.
 */
export function isPortalNotConfiguredError(message: string | null | undefined): boolean {
  if (!message) return false;
  return /billing portal|portal.*(not|no).*(configur|enabled|set up)|no configuration|configuration.*portal/i
    .test(message);
}
