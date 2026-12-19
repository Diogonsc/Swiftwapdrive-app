-- 046: autenticação interna robusta à rotação da service role key.
-- Causa raiz (2026-12-19): trigger enviava a service role key antiga do
-- Vault (julho/2026); extract-media-data só aceitava igualdade com a chave
-- atual do ambiente, então toda classificação retornava "Não autenticado"
-- e ficava pending (35 pendentes desde 06/12).
-- Correção: segredo interno dedicado no Vault ('internal_function_secret',
-- criado fora da migration, nunca versionado) enviado em x-internal-secret;
-- a função valida contra INTERNAL_FUNCTION_SECRET. Service role antiga fica
-- só como fallback de transição no header Authorization.

CREATE OR REPLACE FUNCTION public.enqueue_media_extraction_on_completed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'net'
AS $function$
DECLARE
  v_enabled boolean;
  v_project_url text;
  v_service_role_key text;
  v_internal_secret text;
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
      media_file_id, user_id, extraction_status, error_message, processed_at
    ) VALUES (
      NEW.id, NEW.user_id, 'failed',
      CASE v_reason
        WHEN 'plan_not_eligible' THEN 'Plano atual não inclui classificação inteligente. Faça upgrade para Profissional ou Scale.'
        WHEN 'limit_exceeded' THEN format('Limite mensal de extrações atingido (%s/%s).', v_used, v_limit)
        ELSE 'Extração IA indisponível para este plano.'
      END,
      NOW()
    );

    UPDATE public.media_files SET extraction_status = 'failed' WHERE id = NEW.id;
    RETURN NEW;
  END IF;

  INSERT INTO public.media_extractions (media_file_id, user_id, extraction_status)
  VALUES (NEW.id, NEW.user_id, 'pending');

  UPDATE public.media_files SET extraction_status = 'pending' WHERE id = NEW.id;

  v_project_url := public.read_vault_secret('supabase_project_url');
  v_service_role_key := public.read_vault_secret('service_role_key');
  v_internal_secret := public.read_vault_secret('internal_function_secret');

  IF v_project_url IS NOT NULL AND (v_internal_secret IS NOT NULL OR v_service_role_key IS NOT NULL) THEN
    PERFORM net.http_post(
      url := rtrim(v_project_url, '/') || '/functions/v1/extract-media-data',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || COALESCE(v_internal_secret, v_service_role_key),
        'x-internal-secret', COALESCE(v_internal_secret, '')
      ),
      body := jsonb_build_object('media_file_id', NEW.id, 'user_id', NEW.user_id),
      timeout_milliseconds := 30000
    );
  ELSE
    RAISE WARNING
      'enqueue_media_extraction: secrets supabase_project_url/internal_function_secret ausentes no Vault — extração permanece em pending (media_file_id=%)',
      NEW.id;
  END IF;

  RETURN NEW;
END;
$function$

