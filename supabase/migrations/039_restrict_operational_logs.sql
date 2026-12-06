-- Webhook and notification writers authenticate with service_role.
DROP POLICY IF EXISTS "Webhook read connections" ON public.connections;
DROP POLICY IF EXISTS "Webhook insert logs" ON public.sync_logs;
DROP POLICY IF EXISTS "Service role can insert email notifications" ON public.email_notifications_log;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.sync_logs FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.email_notifications_log FROM PUBLIC, anon, authenticated;
