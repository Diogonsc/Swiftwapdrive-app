-- =====================================================
-- pg_cron: Lembretes automáticos de checklist (PRD Fase 4)
-- =====================================================
-- Execute manualmente no SQL Editor do Supabase após deploy de
-- process-checklist-reminders e secrets no Vault.
-- Pré-requisitos: pg_cron, pg_net, read_vault_secret (migration 023).

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Remove job anterior se existir (idempotente)
SELECT cron.unschedule(jobid)
FROM cron.job
WHERE jobname = 'checklist-reminders-daily';

SELECT cron.schedule(
  'checklist-reminders-daily',
  '0 10 * * *',
  $$
  SELECT net.http_post(
    url := rtrim(public.read_vault_secret('supabase_project_url'), '/') || '/functions/v1/process-checklist-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || public.read_vault_secret('service_role_key')
    ),
    body := '{}'::jsonb
  ) AS request_id;
  $$
);

-- Verificar: SELECT jobid, jobname, schedule FROM cron.job;
