-- =====================================================
-- Migration 025: Limites de extração por plano (PRD §9)
-- =====================================================
-- Apenas operações ADD + CREATE OR REPLACE.
--
-- CORREÇÃO (pós-deploy): esta migration recria
-- enqueue_media_extraction_on_completed() e, na versão original,
-- reintroduziu o bug de timeout de 5s (padrão do pg_net) que já
-- havia sido corrigido manualmente em produção via hotfix na 023.
-- Foi adicionado timeout_milliseconds := 30000 na chamada net.http_post
-- abaixo para não perder esse fix numa reaplicação desta migration.

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS monthly_extraction_limit INTEGER,
  ADD COLUMN IF NOT EXISTS extractions_used_current_month INTEGER NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.subscriptions.monthly_extraction_limit IS
  'Limite mensal de extrações IA; espelha plan_definitions quando disponível.';
COMMENT ON COLUMN public.subscriptions.extractions_used_current_month IS
  'Contador de extrações IA no ciclo mensal atual.';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'plan_definitions'
  ) THEN
    ALTER TABLE public.plan_definitions
      ADD COLUMN IF NOT EXISTS monthly_extraction_limit INTEGER;

    UPDATE public.plan_definitions
    SET monthly_extraction_limit = 0
    WHERE id = 'starter' AND monthly_extraction_limit IS NULL;

    UPDATE public.plan_definitions
    SET monthly_extraction_limit = 200
    WHERE id = 'professional' AND monthly_extraction_limit IS NULL;

    UPDATE public.plan_definitions
    SET monthly_extraction_limit = 600
    WHERE id = 'scale' AND monthly_extraction_limit IS NULL;
  END IF;
END $$;

UPDATE public.subscriptions
SET monthly_extraction_limit = CASE
  WHEN plan::text IN ('professional', 'pro') THEN 200
  WHEN plan::text IN ('scale', 'business') THEN 600
  ELSE 0
END
WHERE monthly_extraction_limit IS NULL;

CREATE OR REPLACE FUNCTION public.increment_extractions_used(p_user_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.subscriptions
  SET extractions_used_current_month = COALESCE(extractions_used_current_month, 0) + 1
  WHERE user_id = p_user_id;
$$;

COMMENT ON FUNCTION public.increment_extractions_used(uuid) IS
  'Incrementa contador mensal de extrações IA após processamento bem-sucedido.';

CREATE OR REPLACE FUNCTION public.plan_allows_ai_extraction(p_user_id uuid)
RETURNS TABLE(
  allowed boolean,
  reason_code text,
  used_count integer,
  limit_count integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan text;
  v_limit integer;
  v_used integer;
BEGIN
  SELECT
    COALESCE(s.plan::text, 'starter'),
    COALESCE(s.monthly_extraction_limit, 0),
    COALESCE(s.extractions_used_current_month, 0)
  INTO v_plan, v_limit, v_used
  FROM public.subscriptions s
  WHERE s.user_id = p_user_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 'no_subscription'::text, 0, 0;
    RETURN;
  END IF;

  IF v_plan NOT IN ('professional', 'scale', 'pro', 'business') THEN
    RETURN QUERY SELECT false, 'plan_not_eligible'::text, v_used, v_limit;
    RETURN;
  END IF;

  IF v_limit IS NULL OR v_limit <= 0 THEN
    v_limit := CASE
      WHEN v_plan IN ('professional', 'pro') THEN 200
      WHEN v_plan IN ('scale', 'business') THEN 600
      ELSE 0
    END;
  END IF;

  IF v_used >= v_limit THEN
    RETURN QUERY SELECT false, 'limit_exceeded'::text, v_used, v_limit;
    RETURN;
  END IF;

  RETURN QUERY SELECT true, NULL::text, v_used, v_limit;
END;
$$;

COMMENT ON FUNCTION public.plan_allows_ai_extraction(uuid) IS
  'Verifica se o usuário pode enfileirar/processar extração IA (plano + limite mensal).';

-- Atualiza trigger de enfileiramento com checagem de plano/limite
CREATE OR REPLACE FUNCTION public.enqueue_media_extraction_on_completed()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net
AS $$
DECLARE
  v_enabled boolean;
  v_project_url text;
  v_service_role_key text;
  v_plan_ok boolean;
  v_reason text;
  v_used integer;
  v_limit integer;
BEGIN
  IF NEW.status <> 'completed' OR OLD.status = 'completed' THEN
    RETURN NEW;
  END IF;

  SELECT ai_extraction_enabled
  INTO v_enabled
  FROM public.user_settings
  WHERE user_id = NEW.user_id;

  IF NOT COALESCE(v_enabled, false) THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.media_extractions WHERE media_file_id = NEW.id
  ) THEN
    RETURN NEW;
  END IF;

  SELECT p.allowed, p.reason_code, p.used_count, p.limit_count
  INTO v_plan_ok, v_reason, v_used, v_limit
  FROM public.plan_allows_ai_extraction(NEW.user_id) AS p;

  IF NOT COALESCE(v_plan_ok, false) THEN
    INSERT INTO public.media_extractions (
      media_file_id,
      user_id,
      extraction_status,
      error_message,
      processed_at
    ) VALUES (
      NEW.id,
      NEW.user_id,
      'failed',
      CASE v_reason
        WHEN 'plan_not_eligible' THEN 'Plano atual não inclui classificação inteligente. Faça upgrade para Profissional ou Scale.'
        WHEN 'limit_exceeded' THEN format(
          'Limite mensal de extrações atingido (%s/%s).',
          v_used,
          v_limit
        )
        ELSE 'Extração IA indisponível para este plano.'
      END,
      NOW()
    );

    UPDATE public.media_files
    SET extraction_status = 'failed'
    WHERE id = NEW.id;

    RETURN NEW;
  END IF;

  INSERT INTO public.media_extractions (
    media_file_id,
    user_id,
    extraction_status
  ) VALUES (
    NEW.id,
    NEW.user_id,
    'pending'
  );

  UPDATE public.media_files
  SET extraction_status = 'pending'
  WHERE id = NEW.id;

  v_project_url := public.read_vault_secret('supabase_project_url');
  v_service_role_key := public.read_vault_secret('service_role_key');

  IF v_project_url IS NOT NULL AND v_service_role_key IS NOT NULL THEN
    PERFORM net.http_post(
      url := rtrim(v_project_url, '/') || '/functions/v1/extract-media-data',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_service_role_key
      ),
      body := jsonb_build_object(
        'media_file_id', NEW.id,
        'user_id', NEW.user_id
      ),
      timeout_milliseconds := 30000
    );
  ELSE
    RAISE WARNING
      'enqueue_media_extraction: secrets supabase_project_url/service_role_key ausentes no Vault — extração permanece em pending (media_file_id=%)',
      NEW.id;
  END IF;

  RETURN NEW;
END;
$$;