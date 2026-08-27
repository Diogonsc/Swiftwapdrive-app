-- Isola tokens Meta/Twilio da tabela legível por authenticated.
-- Tokens passam a viver em public.whatsapp_connection_secrets, acessível só via service_role.

CREATE TABLE IF NOT EXISTS public.whatsapp_connection_secrets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id UUID NOT NULL REFERENCES public.whatsapp_connections(id) ON DELETE CASCADE,
  meta_access_token TEXT,
  twilio_account_sid TEXT,
  twilio_auth_token TEXT,
  twilio_subaccount_auth_token TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT whatsapp_connection_secrets_connection_id_key UNIQUE (connection_id)
);

COMMENT ON TABLE public.whatsapp_connection_secrets IS
  'Credenciais de provedor WhatsApp. Não conceder SELECT à role authenticated.';
COMMENT ON COLUMN public.whatsapp_connection_secrets.meta_access_token IS
  'Token de acesso permanente (System User Token) da Meta';
COMMENT ON COLUMN public.whatsapp_connection_secrets.twilio_account_sid IS
  'Twilio Account SID (ACxxxxxx)';
COMMENT ON COLUMN public.whatsapp_connection_secrets.twilio_auth_token IS
  'Twilio Auth Token da conta principal';
COMMENT ON COLUMN public.whatsapp_connection_secrets.twilio_subaccount_auth_token IS
  'Twilio Auth Token da subaccount do cliente';

INSERT INTO public.whatsapp_connection_secrets (
  connection_id,
  meta_access_token,
  twilio_account_sid,
  twilio_auth_token,
  twilio_subaccount_auth_token
)
SELECT
  id,
  meta_access_token,
  twilio_account_sid,
  twilio_auth_token,
  twilio_subaccount_auth_token
FROM public.whatsapp_connections
WHERE meta_access_token IS NOT NULL
   OR twilio_account_sid IS NOT NULL
   OR twilio_auth_token IS NOT NULL
   OR twilio_subaccount_auth_token IS NOT NULL
ON CONFLICT (connection_id) DO UPDATE
SET
  meta_access_token = EXCLUDED.meta_access_token,
  twilio_account_sid = EXCLUDED.twilio_account_sid,
  twilio_auth_token = EXCLUDED.twilio_auth_token,
  twilio_subaccount_auth_token = EXCLUDED.twilio_subaccount_auth_token,
  updated_at = NOW();

DROP TRIGGER IF EXISTS update_whatsapp_connection_secrets_updated_at
  ON public.whatsapp_connection_secrets;
CREATE TRIGGER update_whatsapp_connection_secrets_updated_at
BEFORE UPDATE ON public.whatsapp_connection_secrets
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.whatsapp_connection_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_connection_secrets FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role whatsapp connection secrets"
  ON public.whatsapp_connection_secrets;
CREATE POLICY "Service role whatsapp connection secrets"
ON public.whatsapp_connection_secrets
FOR ALL TO service_role
USING (true)
WITH CHECK (true);

REVOKE ALL ON TABLE public.whatsapp_connection_secrets FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.whatsapp_connection_secrets TO service_role;

-- Preserva o comportamento atual de disconnect: zera tokens ao desconectar.
CREATE OR REPLACE FUNCTION public.clear_whatsapp_connection_secrets_on_disconnect()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'disconnected' AND OLD.status IS DISTINCT FROM 'disconnected' THEN
    UPDATE public.whatsapp_connection_secrets
    SET
      meta_access_token = NULL,
      twilio_account_sid = NULL,
      twilio_auth_token = NULL,
      twilio_subaccount_auth_token = NULL,
      updated_at = NOW()
    WHERE connection_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_clear_whatsapp_connection_secrets_on_disconnect
  ON public.whatsapp_connections;
CREATE TRIGGER trg_clear_whatsapp_connection_secrets_on_disconnect
AFTER UPDATE OF status ON public.whatsapp_connections
FOR EACH ROW
EXECUTE FUNCTION public.clear_whatsapp_connection_secrets_on_disconnect();

ALTER TABLE public.whatsapp_connections
  DROP COLUMN IF EXISTS meta_access_token,
  DROP COLUMN IF EXISTS twilio_account_sid,
  DROP COLUMN IF EXISTS twilio_auth_token,
  DROP COLUMN IF EXISTS twilio_subaccount_auth_token;
