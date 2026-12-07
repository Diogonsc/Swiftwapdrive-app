-- Teste grátis de 7 dias (SwiftWapDrive)
--
-- Regras do teste:
-- - Novo usuário que nunca teve assinatura no Stripe ganha 7 dias grátis
--   no plano escolhido (cobrança só começa após o teste, com o cartão
--   cadastrado no checkout do Stripe).
-- - Um teste por usuário: `trial_used` impede um segundo teste, mesmo que
--   o usuário cancele e tente assinar de novo.
-- - `trial_started_at` / `trial_ends_at` vêm do Stripe (trial_start /
--   trial_end da subscription) e alimentam o aviso de dias restantes no app.
-- - Quando o teste termina sem pagamento (cancelamento, `unpaid` ou
--   `incomplete_expired`), o webhook reverte o plano para 'free'
--   (limite 0, sem excedente) — sem isso, o processamento continuaria
--   liberado e o teste não teria fim.
-- Aplicar no Supabase SQL Editor (ou via CLI). Idempotente.

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS trial_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS trial_ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS trial_used boolean NOT NULL DEFAULT false;
