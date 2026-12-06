-- Signup collects payment through Stripe; an account alone must not grant a paid service.
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS usage_period_start timestamptz;
UPDATE public.subscriptions SET usage_period_start = current_period_start
  WHERE usage_period_start IS NULL AND current_period_start IS NOT NULL;
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'user');
  INSERT INTO public.user_settings (user_id) VALUES (NEW.id);
  INSERT INTO public.connections (user_id) VALUES (NEW.id);
  INSERT INTO public.subscriptions (
    user_id, plan, status, monthly_file_limit, monthly_storage_mb, is_active, overage_enabled
  ) VALUES (NEW.id, 'free', 'pending', 0, 1024, false, false);
  INSERT INTO public.integration_status (user_id) VALUES (NEW.id);
  RETURN NEW;
END $$;
