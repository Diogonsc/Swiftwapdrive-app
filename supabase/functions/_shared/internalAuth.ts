/**
 * Autenticação de chamadas internas entre trigger (pg_net) e Edge Functions.
 *
 * Causa raiz corrigida em 2026-12-19: o trigger enviava a service role key
 * guardada no Vault em julho/2026; após rotação/formato novo da chave, ela
 * não batia mais com SUPABASE_SERVICE_ROLE_KEY do ambiente da função e toda
 * classificação caía em "Não autenticado".
 *
 * Correção robusta à rotação da service role: segredo interno dedicado
 * (INTERNAL_FUNCTION_SECRET nos secrets da função + 'internal_function_secret'
 * no Vault), enviado no header x-internal-secret. A service role atual do
 * ambiente continua aceita como Bearer para chamadas função->função.
 * Nenhum caminho público: sem segredo interno, sem service role atual e sem
 * JWT de usuário válido, a chamada é recusada.
 */

export function timingSafeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export interface InternalAuthEnv {
  internalSecret?: string | null;
  serviceRoleKey?: string | null;
}

/** true se a requisição prova ser chamada interna (trigger ou outra função). */
export function isInternalRequest(
  headers: { get(name: string): string | null },
  env: InternalAuthEnv,
): boolean {
  const internalSecret = env.internalSecret?.trim();
  const headerSecret = headers.get("x-internal-secret")?.trim();
  if (internalSecret && headerSecret && timingSafeEqual(headerSecret, internalSecret)) {
    return true;
  }
  const auth = headers.get("Authorization");
  const bearer = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!bearer) return false;
  if (internalSecret && timingSafeEqual(bearer, internalSecret)) return true;
  const serviceKey = env.serviceRoleKey?.trim();
  if (serviceKey && timingSafeEqual(bearer, serviceKey)) return true;
  return false;
}
