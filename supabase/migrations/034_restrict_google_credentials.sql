-- Keep provider credentials accessible to backend service-role functions only.
-- Table-level grants override column-level revocations, so replace the broad
-- grants with explicit privileges on non-secret columns.
DO $$
DECLARE
  v_table_name text;
  safe_columns text;
  all_columns text;
BEGIN
  FOREACH v_table_name IN ARRAY ARRAY['connections', 'google_drive_accounts'] LOOP
    SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position),
           string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
             FILTER (WHERE column_name NOT IN (
               'access_token', 'refresh_token', 'google_access_token',
               'google_refresh_token', 'google_client_secret', 'twilio_auth_token'
             ))
      INTO all_columns, safe_columns
      FROM information_schema.columns
     WHERE table_schema = 'public' AND information_schema.columns.table_name = v_table_name;

    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', v_table_name);
    EXECUTE format('REVOKE SELECT (%s), INSERT (%s), UPDATE (%s), REFERENCES (%s) ON public.%I FROM PUBLIC, anon, authenticated',
      all_columns, all_columns, all_columns, all_columns, v_table_name);
    EXECUTE format('GRANT SELECT (%s), INSERT (%s), UPDATE (%s) ON public.%I TO authenticated',
      safe_columns, safe_columns, safe_columns, v_table_name);
    EXECUTE format('GRANT DELETE ON public.%I TO authenticated', v_table_name);
  END LOOP;
END $$;

-- Disconnecting through the UI must also remove server-only credentials.
CREATE OR REPLACE FUNCTION public.clear_google_credentials_on_disconnect()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'disconnected' AND OLD.status IS DISTINCT FROM 'disconnected' THEN
    NEW.access_token := NULL;
    NEW.refresh_token := NULL;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_clear_google_credentials_on_disconnect ON public.google_drive_accounts;
CREATE TRIGGER trg_clear_google_credentials_on_disconnect
BEFORE UPDATE OF status ON public.google_drive_accounts
FOR EACH ROW EXECUTE FUNCTION public.clear_google_credentials_on_disconnect();

CREATE OR REPLACE FUNCTION public.clear_legacy_google_credentials_on_disconnect()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'disconnected' AND OLD.status IS DISTINCT FROM 'disconnected'
     AND NOT EXISTS (SELECT 1 FROM public.google_drive_accounts
       WHERE user_id = NEW.user_id AND status IN ('connected', 'pending')) THEN
    UPDATE public.connections SET google_access_token = NULL, google_refresh_token = NULL,
      google_token_expires_at = NULL, google_status = 'disconnected'
      WHERE user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_clear_legacy_google_credentials_on_disconnect ON public.google_drive_accounts;
CREATE TRIGGER trg_clear_legacy_google_credentials_on_disconnect
AFTER UPDATE OF status ON public.google_drive_accounts
FOR EACH ROW EXECUTE FUNCTION public.clear_legacy_google_credentials_on_disconnect();
