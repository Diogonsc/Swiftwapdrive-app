-- Webhooks and processors use service_role. Browsers only read media and must
-- never insert or rewrite provider IDs, ownership or processing status.
DROP POLICY IF EXISTS "Webhook insert media" ON public.media_files;
DROP POLICY IF EXISTS "Users manage own media" ON public.media_files;
DROP POLICY IF EXISTS "Users view own media" ON public.media_files;
CREATE POLICY "Users view own media" ON public.media_files FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.media_files FROM PUBLIC, anon, authenticated;

-- A routing rule may only connect resources owned by its author.
CREATE OR REPLACE FUNCTION public.validate_media_routing_ownership()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.whatsapp_connections
    WHERE id = NEW.whatsapp_connection_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'A conexão WhatsApp não pertence ao usuário';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.google_drive_accounts
    WHERE id = NEW.google_drive_account_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'A conta Google não pertence ao usuário';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_validate_media_routing_ownership ON public.media_routing_rules;
CREATE TRIGGER trg_validate_media_routing_ownership BEFORE INSERT OR UPDATE
ON public.media_routing_rules FOR EACH ROW EXECUTE FUNCTION public.validate_media_routing_ownership();
