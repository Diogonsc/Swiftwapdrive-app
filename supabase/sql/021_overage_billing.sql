-- =====================================================
-- 021 - Excedente (overage) via Stripe metered billing
-- =====================================================

-- 1) Coluna para armazenar o Stripe Subscription Item ID do price metered
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS overage_subscription_item_id TEXT,
  ADD COLUMN IF NOT EXISTS overage_price_id TEXT,
  ADD COLUMN IF NOT EXISTS current_period_start TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS current_period_end TIMESTAMPTZ;

-- 2) Índice para lookup por stripe_customer_id (usado pelo webhook)
CREATE INDEX IF NOT EXISTS idx_subscriptions_stripe_customer
  ON public.subscriptions (stripe_customer_id)
  WHERE stripe_customer_id IS NOT NULL;

-- 3) Índice para lookup por stripe_subscription_id
CREATE INDEX IF NOT EXISTS idx_subscriptions_stripe_sub
  ON public.subscriptions (stripe_subscription_id)
  WHERE stripe_subscription_id IS NOT NULL;
