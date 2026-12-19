-- =====================================================
-- Migration 047: Etapa 3 (alerta de documento faltante)
-- Apenas operações ADD. Feature flag desligada por padrão:
-- produção continua como hoje até ligar por usuário.
-- Lembrete automático continua opt-in por checklist
-- (whatsapp_reminder_enabled, default false desde a 024) e
-- passa a exigir também a flag missing_docs_enabled.
-- =====================================================

ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS missing_docs_enabled BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.user_settings.missing_docs_enabled IS
  'Opt-in Etapa 3: modelos de checklist por caso, painel de pendências e lembrete com aprovação. Default false.';

-- Itens nomeados do checklist (modelo aplicado/editado pelo usuário).
-- Formato: [{key,label,categories[],matchMode,keywords[],manualReceivedAt}]
-- required_categories (024) continua como resumo p/ compatibilidade.
ALTER TABLE public.contact_document_checklists
  ADD COLUMN IF NOT EXISTS template_key TEXT,
  ADD COLUMN IF NOT EXISTS items JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

COMMENT ON COLUMN public.contact_document_checklists.items IS
  'Etapa 3: itens nomeados do checklist com mapeamento categoria/palavra-chave.';
COMMENT ON COLUMN public.contact_document_checklists.completed_at IS
  'Etapa 3: quando todos os itens foram recebidos (automático ou manual). NULL = pendente.';

-- Backfill de checklists legados (só categorias) para itens genéricos.
UPDATE public.contact_document_checklists
SET items = COALESCE((
  SELECT jsonb_agg(jsonb_build_object(
    'key', category,
    'label', category,
    'categories', jsonb_build_array(category),
    'matchMode', 'category',
    'keywords', '[]'::jsonb
  ))
  FROM unnest(required_categories) AS category
), '[]'::jsonb)
WHERE items = '[]'::jsonb;

-- Modelos próprios do usuário (editáveis). Modelos prontos por tipo
-- de caso vivem no código (_shared/missingDocs.ts) com i18n PT-BR/EN.
CREATE TABLE IF NOT EXISTS public.checklist_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_checklist_templates_user_id
  ON public.checklist_templates(user_id);

DROP TRIGGER IF EXISTS trg_checklist_templates_updated_at ON public.checklist_templates;
CREATE TRIGGER trg_checklist_templates_updated_at
  BEFORE UPDATE ON public.checklist_templates
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.checklist_templates ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='checklist_templates'
      AND policyname='Users manage own checklist templates') THEN
    CREATE POLICY "Users manage own checklist templates" ON public.checklist_templates
      FOR ALL TO authenticated
      USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='checklist_templates'
      AND policyname='Service role full access checklist templates') THEN
    CREATE POLICY "Service role full access checklist templates" ON public.checklist_templates
      FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Última mensagem recebida por contato: decide a janela de 24h da
-- Meta para texto livre. Só metadado (telefone + horário), gravado
-- pelo webhook apenas com missing_docs_enabled ligada. Sem conteúdo.
CREATE TABLE IF NOT EXISTS public.whatsapp_contact_activity (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_phone_normalized TEXT NOT NULL CHECK (sender_phone_normalized ~ '^[0-9]{8,15}$'),
  last_inbound_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, sender_phone_normalized)
);

ALTER TABLE public.whatsapp_contact_activity ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='whatsapp_contact_activity'
      AND policyname='Users view own contact activity') THEN
    CREATE POLICY "Users view own contact activity" ON public.whatsapp_contact_activity
      FOR SELECT TO authenticated USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='whatsapp_contact_activity'
      AND policyname='Service role full access contact activity') THEN
    CREATE POLICY "Service role full access contact activity" ON public.whatsapp_contact_activity
      FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Registro de todo lembrete tentado/enviado (auditoria da cobrança).
CREATE TABLE IF NOT EXISTS public.checklist_reminder_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  checklist_id UUID REFERENCES public.contact_document_checklists(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp_freeform', 'whatsapp_template')),
  status TEXT NOT NULL CHECK (status IN ('sent', 'blocked_outside_window', 'failed')),
  sent_by TEXT NOT NULL DEFAULT 'manual' CHECK (sent_by IN ('manual', 'automatic')),
  missing_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  message_text TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_checklist_reminder_log_user_created
  ON public.checklist_reminder_log(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_checklist_reminder_log_checklist
  ON public.checklist_reminder_log(checklist_id, created_at DESC);

ALTER TABLE public.checklist_reminder_log ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='checklist_reminder_log'
      AND policyname='Users view own reminder log') THEN
    CREATE POLICY "Users view own reminder log" ON public.checklist_reminder_log
      FOR SELECT TO authenticated USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='checklist_reminder_log'
      AND policyname='Service role full access reminder log') THEN
    CREATE POLICY "Service role full access reminder log" ON public.checklist_reminder_log
      FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Cron de lembretes automáticos: passa a usar o segredo interno
-- (Vault) em vez da service role antiga, como na migration 046.
-- O job continua existindo, mas a função só envia com flag ligada +
-- opt-in por checklist + janela de 24h aberta.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'checklist-reminders-daily') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'checklist-reminders-daily';
    PERFORM cron.schedule(
      'checklist-reminders-daily',
      '0 10 * * *',
      $cron$
      SELECT net.http_post(
        url := rtrim(public.read_vault_secret('supabase_project_url'), '/') || '/functions/v1/process-checklist-reminders',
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
  RAISE WARNING '047: não foi possível reagendar checklist-reminders-daily: %', SQLERRM;
END $$;
