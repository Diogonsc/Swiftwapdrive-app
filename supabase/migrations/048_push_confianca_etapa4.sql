-- =====================================================
-- Migration 048: Etapa 4 enxuta (confiança + push PWA)
-- Apenas operações ADD. Decisão 2026-12-19: sem envio pago
-- ao cliente final; o canal oficial de aviso ao profissional
-- é push notification no PWA (Web Push/VAPID).
-- Feature flag desligada por padrão: produção continua como
-- hoje até ligar por usuário (primeiro só a conta principal).
-- =====================================================

ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS push_notifications_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS push_pref_new_documents BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_pref_review_queue BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_pref_checklist_completed BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_pref_missing_docs_daily BOOLEAN NOT NULL DEFAULT true;

COMMENT ON COLUMN public.user_settings.push_notifications_enabled IS
  'Opt-in Etapa 4: avisos push no PWA (documento novo, revisão, checklist completo, pendências diárias). Default false.';
COMMENT ON COLUMN public.user_settings.push_pref_new_documents IS
  'Etapa 4: push de documento novo organizado (agrupado com cooldown).';
COMMENT ON COLUMN public.user_settings.push_pref_review_queue IS
  'Etapa 4: push de arquivo aguardando revisão de classificação.';
COMMENT ON COLUMN public.user_settings.push_pref_checklist_completed IS
  'Etapa 4: push quando a documentação de um cliente completa.';
COMMENT ON COLUMN public.user_settings.push_pref_missing_docs_daily IS
  'Etapa 4: resumo diário de documentos faltantes por push (1x/dia).';

-- Inscrições Web Push por usuário/dispositivo. A tabela já existe em
-- produção (sql/019); o CREATE IF NOT EXISTS mantém a migration
-- aplicável também num banco novo. Endpoint/chaves são do navegador,
-- nunca exibidos no painel.
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, endpoint)
);

ALTER TABLE public.push_subscriptions
  ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'pt-BR',
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;

COMMENT ON COLUMN public.push_subscriptions.language IS
  'Etapa 4: idioma do dispositivo no momento da inscrição (pt-BR/en) para o texto do push.';

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id
  ON public.push_subscriptions(user_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='push_subscriptions'
      AND policyname='Users manage own push subscriptions') THEN
    CREATE POLICY "Users manage own push subscriptions" ON public.push_subscriptions
      FOR ALL TO authenticated
      USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='push_subscriptions'
      AND policyname='Service role push subscriptions') THEN
    CREATE POLICY "Service role push subscriptions" ON public.push_subscriptions
      FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Registro de eventos de push: base do agrupamento/cooldown (não um
-- push por arquivo em lote), do dedupe (checklist completo e resumo
-- diário não repetem) e da auditoria do que foi avisado.
CREATE TABLE IF NOT EXISTS public.push_notification_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'new_document', 'review_queue', 'checklist_completed',
    'missing_docs_daily', 'test', 'legacy_file_saved'
  )),
  status TEXT NOT NULL CHECK (status IN (
    'sent', 'suppressed_cooldown', 'skipped_flag_off', 'skipped_pref_off',
    'skipped_no_subscription', 'skipped_duplicate', 'failed'
  )),
  client_name TEXT,
  dedupe_key TEXT,
  devices_sent INTEGER NOT NULL DEFAULT 0,
  devices_failed INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_push_events_dedupe
  ON public.push_notification_events(dedupe_key)
  WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_push_events_user_type_created
  ON public.push_notification_events(user_id, event_type, created_at DESC);

ALTER TABLE public.push_notification_events ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='push_notification_events'
      AND policyname='Users view own push events') THEN
    CREATE POLICY "Users view own push events" ON public.push_notification_events
      FOR SELECT TO authenticated USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='push_notification_events'
      AND policyname='Service role full access push events') THEN
    CREATE POLICY "Service role full access push events" ON public.push_notification_events
      FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Resumo diário de pendências por push: 12:00 UTC = 09:00 em
-- America/Sao_Paulo. A função só avisa quem tem flag + preferência
-- ligadas e pendência real; sem pendência, nenhum push (sem spam).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'push-daily-digest') THEN
      PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'push-daily-digest';
    END IF;
    PERFORM cron.schedule(
      'push-daily-digest',
      '0 12 * * *',
      $cron$
      SELECT net.http_post(
        url := rtrim(public.read_vault_secret('supabase_project_url'), '/') || '/functions/v1/process-push-digests',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || COALESCE(public.read_vault_secret('internal_function_secret'), public.read_vault_secret('service_role_key')),
          'x-internal-secret', COALESCE(public.read_vault_secret('internal_function_secret'), '')
        ),
        body := '{}'::jsonb
      ) AS request_id;
      $cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING '048: não foi possível agendar push-daily-digest: %', SQLERRM;
END $$;
