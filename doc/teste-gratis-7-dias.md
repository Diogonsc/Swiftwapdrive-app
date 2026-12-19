# Teste grátis — Swiftwapdrive (14 dias sem cartão desde a Etapa 4)

Implementado em 2026-12-07 como 7 dias com cartão. **Atualizado na
Etapa 4 (2026-12-19), conforme o plano de produto: 14 dias sem
cartão** (`payment_method_collection: 'if_required'` +
`trial_settings.end_behavior.missing_payment_method: 'cancel'`).
Sem forma de pagamento no fim do teste, o Stripe cancela a assinatura
e o webhook reverte para o plano free — nada é cobrado. Para
continuar, o usuário adiciona a forma de pagamento no portal do
Stripe (Configurações → Gerenciar assinatura / cancelar).

Segurança do checkout: se o Stripe recusar a combinação sem cartão +
preço medido de excedente, `create-checkout-session` repete a criação
coletando o cartão (mesmos 14 dias) em vez de quebrar a assinatura.
Config de emergência nos secrets da função, sem deploy:
`TRIAL_PERIOD_DAYS` (dias) e `TRIAL_COLLECT_CARD=true` (cartão na
entrada, comportamento antigo).

O restante deste documento descreve o desenho original de 7 dias;
onde ele disser "7 dias/com cartão", vale a regra nova acima.

## Regras

- **7 dias, um teste por usuário.** Só ganha o teste quem nunca teve
  assinatura no Stripe (`stripe_subscription_id` vazio) e nunca usou um
  teste (`trial_used` falso). Cancelou durante o teste e quer assinar de
  novo? Vai direto para a cobrança, sem novo teste.
- **Abandonar o checkout não gasta o teste.** O `trial_used` só é marcado
  quando o checkout é concluído (`checkout.session.completed`).
- **Durante o teste, acesso total.** O Stripe marca a assinatura como
  `trialing`; o app trata `trialing` como ativo (mesmo acesso do plano
  pago, incluindo os limites do plano escolhido).
- **Fim do teste sem pagamento = volta ao plano free.** Quando a
  assinatura é cancelada, fica `unpaid` ou `incomplete_expired`, o webhook
  reverte o plano para `free` (limite 0, sem excedente). Sem isso, o
  `process-media` continuaria processando com o limite do plano pago,
  porque ele lê o limite da linha de `subscriptions` — e o teste não
  teria fim. `past_due` e `incomplete` NÃO revertem: o Stripe ainda está
  tentando cobrar.
- **Fim do teste com pagamento = vira assinatura paga.** O Stripe cobra o
  cartão, a assinatura vira `active`, a primeira fatura
  (`subscription_cycle`) zera os contadores de uso do mês.

## Fluxo completo (verificado)

1. **Cadastro** — `Signup.tsx`: os 3 planos mostram o selo
   "7 dias grátis" e o aviso de que o cartão só é cobrado após o teste.
2. **Checkout** — `create-checkout-session`: consulta a linha de
   `subscriptions` do usuário; se elegível, cria a sessão do Stripe com
   `subscription_data: { trial_period_days: 7 }` (o Stripe coleta o
   cartão, mas só cobra após os 7 dias). Retorna `{ url, trial }`.
3. **Confirmação** — `stripe-webhook` (`checkout.session.completed`):
   busca a subscription no Stripe ANTES do upsert e grava o status real
   (`trialing`, não `active`), `trial_used: true`, `trial_started_at` e
   `trial_ends_at`. Antes, o status era fixo em `active` — o teste seria
   marcado como pago desde o primeiro dia.
4. **Durante o teste** — `TrialBanner` no dashboard mostra os dias
   restantes e a data em que a cobrança começa (plano + valor). No
   último dia, o aviso muda para "termina hoje". Quando vira `active`,
   o aviso some sozinho.
5. **Fim do teste com pagamento** — `customer.subscription.updated`
   (`trialing` → `active`) + `invoice.paid` (zera contadores do mês).
6. **Fim do teste sem pagamento** — `customer.subscription.updated` ou
   `customer.subscription.deleted` revertem o plano para `free`; o
   `process-media` passa a ignorar os arquivos (limite 0, sem
   excedente), como já fazia para o plano free.
7. **Assinar novamente** — `Settings.tsx`, cartão "Consumo do mês":
   quando o plano é `free`, aparece o botão "Assinar o plano
   Profissional", que abre o checkout do Stripe direto (sem novo teste).
   Antes, só existia o checkout no cadastro — quem terminasse o teste
   não tinha como assinar sozinho.

## Arquivos alterados

- `supabase/migrations/042_trial_support.sql` — colunas `trial_started_at`,
  `trial_ends_at`, `trial_used` em `subscriptions`.
- `supabase/functions/_shared/trial.ts` (novo) — regras puras do teste
  (`isTrialEligible`, `mapStripeSubscriptionStatus`,
  `shouldRevertToFreePlan`, `trialDaysRemaining`, `FREE_PLAN_REVERT`).
- `supabase/functions/create-checkout-session/index.ts` — elegibilidade +
  `trial_period_days: 7`.
- `supabase/functions/stripe-webhook/index.ts` — status real no checkout,
  `is_active` para `trialing`, reversão para free no cancelamento.
- `src/components/subscription/TrialBanner.tsx` (novo) + montado em
  `src/pages/Index.tsx`.
- `src/pages/Signup.tsx` — selo + aviso do teste; preços movidos para
  `src/lib/plans.ts` (novo, reutilizado por Configurações).
- `src/pages/Settings.tsx` — botão de assinar novamente (plano free).
- `src/types/database.ts` — colunas do teste + `status` em `subscriptions`.
- `src/i18n/locales/{pt-BR,en}.json` e `pt-BR-extra.json`/`en-extra.json`
  — textos do selo, do aviso e do banner.
- `src/test/trial.test.ts` (novo) — 11 testes das regras do teste.

## Verificação feita (2026-12-07)

- `npm test`: 31 testes passam, incluindo os 11 novos do teste grátis.
  (`useConnections.test.ts` falha por falta de variáveis de ambiente do
  Supabase neste ambiente — falha pré-existente, confirmada na árvore
  sem as alterações.)
- `npm run build`: passa.
- `npx tsc --noEmit`: passa, sem erros.
- Fluxo conferido por leitura do código: `isCheckoutPaymentConfirmed`
  aceita o checkout com teste (`payment_status: 'paid'`, nada a cobrar
  agora); a fatura do fim do teste tem `billing_reason:
  'subscription_cycle'`, então `invoice.paid` zera os contadores
  corretamente; cancelar durante o teste mantém o acesso até o fim do
  período (o Stripe só emite `deleted` no fim), e depois reverte para
  free.
- **Não verificado aqui:** teste de ponta a ponta com o Stripe em modo
  de teste (checkout real + webhooks reais) — o Deno não está instalado
  neste ambiente e não há acesso ao projeto Supabase/Stripe daqui.

## Antes de abrir para os clientes

1. Aplicar a migration `042_trial_support.sql` no Supabase SQL Editor.
2. Deploy das Edge Functions `create-checkout-session` e
   `stripe-webhook` (e confirmar que o webhook do Stripe continua
   recebendo `checkout.session.completed`, `invoice.paid`,
   `customer.subscription.updated` e `customer.subscription.deleted`).
3. Testar em modo de teste do Stripe: cadastro novo → checkout com
   cartão de teste → conferir `trialing` + banner com 7 dias → simular
   fim do teste (avançar o relógio de teste no Stripe) → conferir
   cobrança e virada para `active`; e o caminho sem pagamento →
   conferir reversão para `free` e arquivos ignorados.
4. Confirmar no painel do Stripe se o e-mail de aviso de fim de teste
   está ativo (o aviso no app já existe; o e-mail é um reforço).
5. Cancelamento durante o teste: hoje não existe portal de
   autoatendimento — o usuário precisa pedir ao suporte. Se quiser,
   o próximo passo é o portal de cobrança do Stripe.
