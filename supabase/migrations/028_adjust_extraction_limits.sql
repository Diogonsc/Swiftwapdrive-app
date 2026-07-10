UPDATE public.plan_definitions
SET monthly_extraction_limit = 120
WHERE id = 'professional';

UPDATE public.plan_definitions
SET monthly_extraction_limit = 350
WHERE id = 'scale';

UPDATE public.subscriptions
SET monthly_extraction_limit = 120
WHERE plan::text IN ('professional', 'pro')
  AND monthly_extraction_limit = 200;

UPDATE public.subscriptions
SET monthly_extraction_limit = 350
WHERE plan::text IN ('scale', 'business')
  AND monthly_extraction_limit = 600;
