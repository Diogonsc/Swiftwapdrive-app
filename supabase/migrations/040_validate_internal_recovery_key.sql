-- Edge runtime service credentials can differ from the legacy service JWT in
-- Vault. Accept the latter only after comparing it inside a service-only RPC.
CREATE OR REPLACE FUNCTION public.is_recovery_service_key(candidate text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT candidate IS NOT NULL AND candidate = public.read_vault_secret('service_role_key');
$$;
REVOKE ALL ON FUNCTION public.is_recovery_service_key(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_recovery_service_key(text) TO service_role;
