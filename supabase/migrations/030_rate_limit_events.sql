-- Rate limiting por usuário/ação para Edge Functions autenticadas.
-- Apenas service_role acessa esta tabela; authenticated/anon não têm GRANT.

CREATE TABLE IF NOT EXISTS public.rate_limit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_events_user_action_created
  ON public.rate_limit_events (user_id, action, created_at DESC);

COMMENT ON TABLE public.rate_limit_events IS
  'Janela deslizante de rate limit das Edge Functions. Sem SELECT para authenticated.';

ALTER TABLE public.rate_limit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limit_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role rate limit events" ON public.rate_limit_events;
CREATE POLICY "Service role rate limit events"
ON public.rate_limit_events
FOR ALL TO service_role
USING (true)
WITH CHECK (true);

REVOKE ALL ON TABLE public.rate_limit_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.rate_limit_events TO service_role;
