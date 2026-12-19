-- =====================================================
-- Migration 049: Etapa 5 — pacote escritório (cobrança manual)
-- Apenas operações ADD. Decisão 2026-12-19: sem envio pago ao
-- cliente final e sem Asaas: pagamento centralizado no Stripe. O módulo registra
-- a cobrança do honorário (valor, vencimento, Pix copia-e-cola ou
-- link informados pelo profissional) e a baixa é manual. Nada é
-- enviado ao cliente final; o aviso de vencimento/vencida vai ao
-- profissional pelo push PWA da Etapa 4.
-- Feature flag desligada por padrão.
-- =====================================================

ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS pacote_escritorio_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS push_pref_billing BOOLEAN NOT NULL DEFAULT true;

COMMENT ON COLUMN public.user_settings.pacote_escritorio_enabled IS
  'Opt-in Etapa 5: pacote escritório (cobranças por cliente, visão única, inadimplência). Default false.';
COMMENT ON COLUMN public.user_settings.push_pref_billing IS
  'Etapa 5: push diário de cobrança vencendo/vencida ao profissional (nunca ao cliente final).';

-- Cobranças de honorário por cliente. Convenções herdadas da régua
-- de cobrança: valor SEMPRE em centavos, telefone em dígitos.
-- Status gravado: pending/paid/cancelled. "Vencida" é derivada
-- (pending + due_date < hoje) para nunca ficar desatualizada.
-- pix_copy_paste/payment_link são informados pelo profissional
-- (modo manual); nenhum Pix é gerado aqui e nenhum pagamento é
-- inventado: paid_at só entra na baixa manual (ou, no futuro, no
-- webhook do Stripe quando o link for gerado pela integração).
CREATE TABLE IF NOT EXISTS public.client_charges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contact_phone_normalized TEXT NOT NULL
    CHECK (contact_phone_normalized ~ '^[0-9]{8,15}$'),
  client_name TEXT NOT NULL CHECK (char_length(trim(client_name)) BETWEEN 1 AND 120),
  description TEXT NOT NULL CHECK (char_length(trim(description)) BETWEEN 1 AND 240),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paid', 'cancelled')),
  pix_copy_paste TEXT CHECK (pix_copy_paste IS NULL OR char_length(pix_copy_paste) <= 2000),
  payment_link TEXT CHECK (payment_link IS NULL OR char_length(payment_link) <= 2000),
  -- Origem da baixa: manual ou webhook do Stripe (link gerado pela
  -- função create-client-charge-link). Asaas fora por decisão do
  -- Diogo: sistema único, Stripe para tudo.
  paid_source TEXT CHECK (paid_source IS NULL OR paid_source IN ('manual', 'stripe_webhook')),
  stripe_checkout_session_id TEXT,
  stripe_payment_intent_id TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((status = 'paid') = (paid_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_client_charges_user_due
  ON public.client_charges(user_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_client_charges_user_phone
  ON public.client_charges(user_id, contact_phone_normalized);

ALTER TABLE public.client_charges ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='client_charges'
      AND policyname='Users manage own client charges') THEN
    CREATE POLICY "Users manage own client charges" ON public.client_charges
      FOR ALL TO authenticated
      USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='client_charges'
      AND policyname='Service role full access client charges') THEN
    CREATE POLICY "Service role full access client charges" ON public.client_charges
      FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Novo tipo de evento push: billing_due (resumo diário ao
-- profissional). Recria o CHECK de event_type incluindo o novo
-- valor, removendo qualquer CHECK anterior sobre a coluna.
DO $$
DECLARE
  constraint_name TEXT;
BEGIN
  FOR constraint_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.push_notification_events'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%event_type%'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.push_notification_events DROP CONSTRAINT %I',
      constraint_name
    );
  END LOOP;
  ALTER TABLE public.push_notification_events
    ADD CONSTRAINT push_notification_events_event_type_check
    CHECK (event_type IN (
      'new_document', 'review_queue', 'checklist_completed',
      'missing_docs_daily', 'billing_due', 'test', 'legacy_file_saved'
    ));
END $$;
