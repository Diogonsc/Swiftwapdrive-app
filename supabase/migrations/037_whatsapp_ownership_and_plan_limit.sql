-- A browser must never create a provider connection or change its identifiers.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.whatsapp_connections FROM PUBLIC, anon, authenticated;
REVOKE UPDATE (status, automation_paused, automation_paused_at, automation_pause_reason) ON public.whatsapp_connections FROM PUBLIC, anon, authenticated;
GRANT UPDATE (status, automation_paused, automation_paused_at, automation_pause_reason)
  ON public.whatsapp_connections TO authenticated;

CREATE OR REPLACE FUNCTION public.protect_whatsapp_connection_changes()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.role() = 'authenticated' AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status <> 'disconnected' THEN
      RAISE EXCEPTION 'A conexão precisa ser ativada pelo processo seguro da Meta';
    END IF;
    NEW.meta_phone_number_id := NULL;
    NEW.meta_waba_id := NULL;
    NEW.meta_token_expires_at := NULL;
    NEW.meta_webhook_verify_token := NULL;
    NEW.connected_at := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_protect_whatsapp_connection_changes ON public.whatsapp_connections;
CREATE TRIGGER trg_protect_whatsapp_connection_changes BEFORE UPDATE ON public.whatsapp_connections
FOR EACH ROW EXECUTE FUNCTION public.protect_whatsapp_connection_changes();

-- Serialize plan checks so concurrent signup requests cannot exceed the limit.
CREATE OR REPLACE FUNCTION public.enforce_whatsapp_connection_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  account_limit integer;
  active_count integer;
BEGIN
  IF NEW.status NOT IN ('pending', 'connected') THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('whatsapp-limit:' || NEW.user_id::text, 0));
  SELECT GREATEST(COALESCE(whatsapp_numbers_limit, 1), 1) INTO account_limit
    FROM public.subscriptions WHERE user_id = NEW.user_id;
  account_limit := COALESCE(account_limit, 1);
  SELECT count(*) INTO active_count FROM public.whatsapp_connections
    WHERE user_id = NEW.user_id AND status IN ('pending', 'connected')
      AND id IS DISTINCT FROM NEW.id
      AND phone_number_id IS DISTINCT FROM NEW.phone_number_id;
  IF active_count >= account_limit THEN
    RAISE EXCEPTION 'Limite de números WhatsApp do plano atingido';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_enforce_whatsapp_connection_limit ON public.whatsapp_connections;
CREATE TRIGGER trg_enforce_whatsapp_connection_limit
BEFORE INSERT OR UPDATE OF status, phone_number_id, user_id ON public.whatsapp_connections
FOR EACH ROW EXECUTE FUNCTION public.enforce_whatsapp_connection_limit();
