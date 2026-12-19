-- =====================================================
-- Migration 044: Etapa 1 do organizador (classificação visível no Drive)
-- Apenas operações ADD. Feature flag desligada por padrão:
-- produção continua exatamente como hoje até ligar por usuário.
-- =====================================================

ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS organizer_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS organizer_name_pattern TEXT NOT NULL DEFAULT 'date_type_client'
    CHECK (organizer_name_pattern IN ('date_type_client', 'client_type_date', 'type_client_date'));

COMMENT ON COLUMN public.user_settings.organizer_enabled IS
  'Opt-in Etapa 1: renomear/mover documento classificado para pasta do cliente no Drive. Default false.';
COMMENT ON COLUMN public.user_settings.organizer_name_pattern IS
  'Padrão de nome do arquivo organizado (opções prontas, sem editor livre).';

ALTER TABLE public.media_files
  ADD COLUMN IF NOT EXISTS organizer_status TEXT
    CHECK (organizer_status IN ('organized', 'pending_review', 'skipped', 'failed')),
  ADD COLUMN IF NOT EXISTS organized_at TIMESTAMPTZ;

COMMENT ON COLUMN public.media_files.organizer_status IS
  'Etapa 1: organized | pending_review (baixa confiança) | skipped | failed. NULL = nunca avaliado.';

-- Cliente nomeado: telefone -> nome exibido na pasta e no arquivo.
CREATE TABLE IF NOT EXISTS public.contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_phone_normalized TEXT NOT NULL CHECK (sender_phone_normalized ~ '^[0-9]{8,15}$'),
  display_name TEXT NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, sender_phone_normalized)
);

CREATE INDEX IF NOT EXISTS idx_contacts_user_id ON public.contacts(user_id);

ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='contacts'
      AND policyname='Users manage own contacts') THEN
    CREATE POLICY "Users manage own contacts" ON public.contacts
      FOR ALL TO authenticated
      USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='contacts'
      AND policyname='Service role full access contacts') THEN
    CREATE POLICY "Service role full access contacts" ON public.contacts
      FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Log de organização: rastro de onde para onde (rollback manual possível).
CREATE TABLE IF NOT EXISTS public.media_organization_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  media_file_id UUID NOT NULL REFERENCES public.media_files(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('organized', 'pending_review', 'skipped', 'failed')),
  document_category TEXT,
  confidence_score NUMERIC(4,3),
  old_file_name TEXT,
  new_file_name TEXT,
  old_folder_id TEXT,
  new_folder_id TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_media_org_log_user_created
  ON public.media_organization_log(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_org_log_media
  ON public.media_organization_log(media_file_id);

ALTER TABLE public.media_organization_log ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='media_organization_log'
      AND policyname='Users view own organization log') THEN
    CREATE POLICY "Users view own organization log" ON public.media_organization_log
      FOR SELECT TO authenticated USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='media_organization_log'
      AND policyname='Service role full access organization log') THEN
    CREATE POLICY "Service role full access organization log" ON public.media_organization_log
      FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Custo real por documento: tokens da classificação (medir antes de precificar).
ALTER TABLE public.media_extractions
  ADD COLUMN IF NOT EXISTS ai_input_tokens INTEGER,
  ADD COLUMN IF NOT EXISTS ai_output_tokens INTEGER;
