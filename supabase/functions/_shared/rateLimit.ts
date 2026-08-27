import { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

/**
 * Janela deslizante: true = dentro do limite (e registra o evento);
 * false = excedeu maxRequests na janela.
 */
export async function checkRateLimit(
  supabaseAdminClient: SupabaseClient,
  userId: string,
  action: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<boolean> {
  const { data, error } = await supabaseAdminClient.rpc('check_and_record_rate_limit', {
    p_user_id: userId,
    p_action: action,
    p_max_requests: maxRequests,
    p_window_seconds: windowSeconds,
  })

  if (error) {
    console.error('[rateLimit] falha ao verificar limite:', error)
    return true
  }

  return data === true
}
