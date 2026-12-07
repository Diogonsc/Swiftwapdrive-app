# Análise de preços — SwiftWapDrive

Análise feita em 2026-12-07. Fontes dos custos: código do projeto
(`supabase/sql/018_three_plans.sql`, `supabase/functions/process-media`,
`supabase/functions/extract-media-data`, `supabase/functions/stripe-webhook`)
e tabelas públicas de Stripe Brasil, Meta WhatsApp e Anthropic/Supabase
de dezembro/2026. Câmbio usado: US$ 1 ≈ R$ 5,40 (aproximado).

## Veredito curto

**Você não toma prejuízo em nenhum plano — pelo contrário, a margem é
muito alta.** O problema não é prejuízo, é o oposto: o excedente é tão
barato (R$ 0,25/arquivo) que ele **anula o motivo de subir de plano**,
e o plano Scale fica sem sentido para arquivos. Recomendação: subir o
excedente para **R$ 0,40–0,50 por arquivo**.

## Os planos hoje

| | Starter | Profissional | Scale |
|---|:---:|:---:|:---:|
| Preço/mês | R$ 59 | R$ 97 | R$ 247 |
| Arquivos inclusos | 80 | 200 | 600 |
| Preço por arquivo incluso | R$ 0,74 | R$ 0,49 | R$ 0,41 |
| Extrações IA inclusas | 0 | 120 | 350 |
| Números WhatsApp / contas Drive | 1 / 1 | 1 / 1 | ilimitado |
| Excedente | R$ 0,25/arquivo | R$ 0,25/arquivo | R$ 0,25/arquivo |

## Custo variável por arquivo (o que cada arquivo custa para você)

| Custo | Valor por arquivo | Por quê |
|---|---:|---|
| Meta WhatsApp | **R$ 0,00** | A Meta só cobra mensagens **enviadas** pela empresa. O SwiftWapDrive só **recebe** arquivos e nunca envia mensagem pelo WhatsApp — não há template, resposta automática nem envio. Mensagem recebida nunca é cobrada. |
| Supabase | **~R$ 0,00** | Plano Pro (US$ 25/mês) inclui 2 milhões de invocações de Edge Functions. Cada arquivo usa ~2–3 invocações (webhook + process-media + extração quando há IA). Mesmo com 100 mil arquivos/mês, continua dentro da cota. |
| Google Drive API | **R$ 0,00** | Gratuita; o armazenamento conta na cota do **usuário**, não na sua. |
| Extração por IA | **~R$ 0,015** | Só para arquivos classificados pela IA. Modelo atual: Claude Haiku 4.5 (US$ 1 por milhão de tokens de entrada, US$ 5 por milhão de saída). Uma classificação típica usa ~1.500 tokens de entrada + ~250 de saída ≈ US$ 0,0028 ≈ R$ 0,015. Documento grande pode chegar a ~R$ 0,03. |
| **Total por arquivo** | **~R$ 0,005 sem IA / ~R$ 0,02 com IA** | |

Ou seja: o custo de processar um arquivo é de **centavos de real**.

## Margem por plano (usando tudo que o plano inclui)

Taxa do Stripe no Brasil (cartão nacional): **3,99% + R$ 0,39** por
cobrança. O excedente entra na mesma fatura mensal da assinatura, então
a taxa incide sobre o total, não por arquivo.

| | Starter | Profissional | Scale |
|---|---:|---:|---:|
| Preço | R$ 59,00 | R$ 97,00 | R$ 247,00 |
| Taxa Stripe | −R$ 2,74 | −R$ 4,26 | −R$ 10,25 |
| Receita líquida | R$ 56,26 | R$ 92,74 | R$ 236,75 |
| Custo variável (uso cheio) | ~R$ 0,40 | ~R$ 2,80 | ~R$ 8,25 |
| **Lucro bruto** | **~R$ 55,86** | **~R$ 89,94** | **~R$ 228,50** |
| Margem bruta | ~99% | ~97% | ~97% |

Mesmo se o usuário estourar o limite e pagar excedente, cada arquivo
extra rende ~R$ 0,24 líquido (R$ 0,25 menos ~3,99% de taxa) contra um
custo de ~R$ 0,01. **O excedente também dá lucro — e muito.**

## Custos fixos e ponto de equilíbrio

- Supabase Pro: US$ 25/mês ≈ **R$ 135/mês** (inclui banco, Auth,
  Edge Functions e 2M de invocações).
- Vercel (frontend): R$ 0 no plano Hobby ou ~R$ 108/mês no Pro.
- Domínio: ~R$ 5/mês.
- **Total fixo: ~R$ 140 a ~R$ 250/mês.**

Ponto de equilíbrio: **3 clientes Starter** (3 × R$ 56 ≈ R$ 168) ou
**2 clientes Profissional** (2 × R$ 93 ≈ R$ 186) já pagam toda a
infraestrutura do mês. A partir daí, praticamente tudo é margem.

## O problema real: o excedente canibaliza os upgrades

O excedente de R$ 0,25 é **mais barato que o arquivo incluso em todos
os planos** (R$ 0,74 / R$ 0,49 / R$ 0,41). Na prática:

- **Starter → Profissional não vale a pena por arquivos.** Um usuário
  Starter que usa 200 arquivos/mês paga R$ 59 + 120 × R$ 0,25 =
  **R$ 89**, menos que os R$ 97 do Profissional. O único motivo real
  para subir para o Profissional hoje é a classificação por IA
  (120 extrações/mês), não os arquivos.
- **Scale nunca vale a pena por arquivos.** Um usuário Profissional que
  usa 600 arquivos/mês paga R$ 97 + 400 × R$ 0,25 = **R$ 197**, menos
  que os R$ 247 do Scale. O Scale só se justifica pelos números
  ilimitados (agências com vários clientes) e pelas 350 extrações.

Custo marginal de cada upgrade:

- Starter → Profissional: (97 − 59) / 120 arquivos = **R$ 0,32/arquivo**
- Profissional → Scale: (247 − 97) / 400 arquivos = **R$ 0,375/arquivo**

Para a escada de planos fazer sentido, o excedente precisa custar
**mais que R$ 0,375 por arquivo**. Por isso a recomendação é
**R$ 0,40** (mínimo para corrigir) ou **R$ 0,50** (com folga). Com
R$ 0,50:

- Starter com 200 arquivos: 59 + 120 × 0,50 = R$ 119 > R$ 97 ✓
- Profissional com 600 arquivos: 97 + 400 × 0,50 = R$ 297 > R$ 247 ✓

E mesmo a R$ 0,50 o excedente continua sendo ~25–50x o custo variável
(R$ 0,01–0,02), ou seja, continua extremamente lucrativo — só deixa de
ser mais barato que subir de plano.

**Onde mudar:** o valor está em `supabase/sql/018_three_plans.sql`
(`overage_price_cents = 25`), no preço configurado no Stripe
(`STRIPE_OVERAGE_PRICE_ID`, que alimenta o medidor
`arquivos_excedentes`), no README e nos textos do app que citam
"R$ 0,25/mídia". Não basta mudar num lugar só.

**AJUSTE APLICADO em 2026-12-07:** excedente passou para **R$ 0,50**
por arquivo — código (constante `OVERAGE_PRICE_PER_FILE_BRL` em
`src/lib/plans.ts`, usada em Configurações e no menu mobile),
mensagens do `process-media`, README, `018_three_plans.sql` e nova
migration `043_overage_price_50.sql`. **Falta o passo externo:** criar
no Stripe um novo preço medido de R$ 0,50 (preços no Stripe são
imutáveis) e atualizar o secret `STRIPE_OVERAGE_PRICE_ID` no Supabase
— sem isso, o Stripe continua cobrando R$ 0,25.

## Custo do teste grátis de 7 dias

Pior caso — um usuário em teste queima o plano inteiro em 7 dias:

- Teste Starter: 80 arquivos ≈ **R$ 0,40**
- Teste Profissional: 200 arquivos + 120 extrações ≈ **R$ 3,00**
- Teste Scale: 600 arquivos + 350 extrações ≈ **R$ 8,25**

É barato. O único risco é abuso (criar várias contas para testar
sempre de graça), e ele já está mitigado porque o teste exige cartão
cadastrado no checkout. Se quiser apertar mais, dá para limitar o uso
durante o teste (ex.: 50 arquivos), mas hoje não é necessário.

## Outros pontos (não são prejuízo, mas valem atenção)

- **Modelo de IA defasado.** A extração usa Claude Haiku 4.5, que já
  está na janela de aposentadoria da Anthropic (o suporte mínimo
  venceu em out/2026; segue ativo, sem compromisso de continuidade).
  O sucessor, Haiku 5.5, custa 10x menos (US$ 0,10 / US$ 0,50 por
  milhão de tokens) — migrar cortaria o custo de IA para ~R$ 0,0015
  por extração. Não é urgente (o custo já é mínimo), mas vale
  planejar a troca. O Gemini está desativado hoje porque exigia
  pré-pagamento mínimo de R$ 200 no GCP.
- **Chargeback:** cada contestação no Stripe custa ~R$ 50–55, além da
  perda do valor. Em escala pequena, é raro e não muda a conta.
- **Impostos não entram nesta análise.** A margem acima é bruta, antes
  de impostos e de eventual emissão de nota (MEI/CNPJ). Se emitir nota
  sobre a receita, reserve esse percentual à parte.
- **Preços do Stripe/Meta conferidos em dez/2026** — as tabelas mudam;
  vale revisar a cada 6 meses, principalmente a da Meta (que mudou o
  modelo de cobrança de mensagens de serviço em out/2026 — sem impacto
  aqui, porque a plataforma não envia mensagens).

## Resumo das recomendações

1. **Subir o excedente para R$ 0,40–0,50/arquivo** (hoje R$ 0,25) —
   única mudança que realmente importa; corrige a escada de planos.
2. Manter os preços dos planos como estão (R$ 59 / R$ 97 / R$ 247) —
   a margem já é de ~97–99%.
3. Quando der, migrar a extração de IA para o Haiku 5.5 (10x mais
   barato) — opcional, economia pequena em valores absolutos.
4. Manter o teste grátis como está — custo por usuário em teste é de
   no máximo ~R$ 8 no pior caso.
