-- Limpeza diária de rate_limit_events (janela de retenção: 2 dias).
-- Não altera jobs de cron existentes.

CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.cleanup_rate_limit_events()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.rate_limit_events
  WHERE created_at < now() - interval '2 days';
END;
$$;

COMMENT ON FUNCTION public.cleanup_rate_limit_events() IS
  'Remove eventos de rate limit com mais de 2 dias. Agendada via pg_cron.';

REVOKE ALL ON FUNCTION public.cleanup_rate_limit_events()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_rate_limit_events()
  TO service_role;

SELECT cron.unschedule(jobid)
FROM cron.job
WHERE jobname = 'cleanup-rate-limit-events-daily';

SELECT cron.schedule(
  'cleanup-rate-limit-events-daily',
  '0 4 * * *',
  $$SELECT public.cleanup_rate_limit_events();$$
);
