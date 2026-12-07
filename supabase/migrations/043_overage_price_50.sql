-- Excedente de R$ 0,25 para R$ 0,50 por arquivo (2026-12-07).
-- A R$ 0,25 o excedente era mais barato que o arquivo incluso em todos
-- os planos e anulava o motivo de subir de plano (ver
-- doc/analise-precos-planos.md). Com R$ 0,50, subir de plano volta a
-- valer a pena: Starter com 200 arquivos = R$ 119 > R$ 97;
-- Profissional com 600 arquivos = R$ 297 > R$ 247.
--
-- ATENÇÃO: isto só atualiza a tabela de referência. O valor que o
-- Stripe realmente cobra vem do preço medido apontado por
-- STRIPE_OVERAGE_PRICE_ID — é preciso criar um novo preço de R$ 0,50
-- no Stripe (recorrente, medido, no medidor `arquivos_excedentes`) e
-- atualizar o secret no Supabase. Preços no Stripe são imutáveis: o
-- preço antigo de R$ 0,25 não pode ser editado, só substituído.

UPDATE public.plan_definitions
SET overage_price_cents = 50
WHERE overage_price_cents = 25;
