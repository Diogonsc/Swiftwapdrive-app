-- =====================================================
-- Migration 023: Trigger assíncrono para extração de IA
-- =====================================================
-- Pré-requisito: migration 022 aplicada em staging.
-- Executar manualmente — NÃO aplicar em produção até validar.
--
-- Pós-deploy (obrigatório para o disparo HTTP funcionar):
--   1. Habilitar pg_net (já incluído abaixo).
--   2. Registrar secrets no Vault (SQL Editor):
--
--      SELECT vault.create_secret(
--        'https://SEU_PROJECT_REF.supabase.co',
--        'supabase_project_url',
--        'URL base do projeto Supabase'
--      );
--
--      SELECT vault.create_secret(
--        'SUA_SERVICE_ROLE_KEY',
--        'service_role_key',
--        'Service role key para chamar extract-media-data'
--      );
--
-- Sem os secrets acima, o trigger cria media_extractions em pending
-- mas não dispara HTTP (RAISE WARNING no log do Postgres).
-- =====================================================

CREATE EXTENSION IF NOT EXISTS pg_net;

-- =========================
-- Helper: ler secret do Vault
-- =========================

CREATE OR REPLACE FUNCTION public.read_vault_secret(p_name text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, vault
AS $$
  SELECT decrypted_secret
  FROM vault.decrypted_secrets
  WHERE name = p_name
  ORDER BY created_at DESC
  LIMIT 1;
$$;

-- =========================
-- Trigger function
-- =========================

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
BEGIN
  -- Só dispara na transição para completed (WHEN no trigger reforça isso)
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

  -- Idempotência: 1 linha por media_file
  IF EXISTS (
    SELECT 1
    FROM public.media_extractions
    WHERE media_file_id = NEW.id
  ) THEN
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
      )
    );
  ELSE
    RAISE WARNING
      'enqueue_media_extraction: secrets supabase_project_url/service_role_key ausentes no Vault — extração permanece em pending (media_file_id=%)',
      NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.enqueue_media_extraction_on_completed() IS
  'Dispara extract-media-data via pg_net após media_files.status = completed. Não altera status de sync.';

-- =========================
-- Trigger (observa apenas status)
-- =========================

DROP TRIGGER IF EXISTS trg_enqueue_media_extraction_on_completed ON public.media_files;

CREATE TRIGGER trg_enqueue_media_extraction_on_completed
  AFTER UPDATE OF status ON public.media_files
  FOR EACH ROW
  WHEN (
    NEW.status = 'completed'
    AND OLD.status IS DISTINCT FROM 'completed'
  )
  EXECUTE FUNCTION public.enqueue_media_extraction_on_completed();
