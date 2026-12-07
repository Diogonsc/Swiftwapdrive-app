# Checklist — Coexistência antes de abrir para todos os clientes

Criado em 2026-12-07, logo após o push do commit `7f1dc1c`
("feat(whatsapp): coexistência como fluxo principal de conexão com a Meta")
para a `main` de https://github.com/Diogonsc/Swiftwapdrive-app.

O código já está no GitHub, mas **o fluxo ainda não está liberado para todos
os clientes**. Este checklist transforma os itens que ficaram pendentes
(ver `doc/plano-conexao-whatsapp.md` e `doc/homologacao-producao.md`) em
passos marcáveis, na ordem em que devem ser feitos.

## 1. Validar o código localmente (antes de qualquer deploy)

- [ ] `npm test` — roda `vitest run`; os testes de
  `src/test/whatsapp-signup.test.tsx` cobrem a coexistência como fluxo
  principal.
- [ ] `npm run build` — roda `vite build`; precisa passar sem erro.
- [ ] `npm run lint` — roda `eslint .`.
- [ ] Conferir que não sobrou nenhum "em preparação / fale com o suporte"
  como bloqueio no fluxo de coexistência (guia e app já foram atualizados,
  mas vale a conferência final na tela).

## 2. Confirmar a aprovação na Meta

- [ ] Confirmar a homologação/aprovação da coexistência (WhatsApp Business
  App Coexistence) para o app — sem isso, a Meta pode recusar a conexão
  mesmo com o código liberado.
- [ ] Conferir no painel da Meta: Tech Provider, verificação da empresa,
  App Review e acessos avançados aplicáveis.
- [ ] Conferir Embedded Signup v4, domínios HTTPS e `VITE_META_APP_ID` /
  `VITE_META_CONFIG_ID`.
- [ ] Conferir callback e `META_APP_ID`, `META_APP_SECRET` e
  `META_WEBHOOK_VERIFY_TOKEN` nas Edge Functions (sem expor os valores).

## 3. Ligar as flags e publicar

- [ ] Supabase → Secrets das Edge Functions: `META_COEXISTENCE_ENABLED=true`
  (o backend lê essa variável em
  `supabase/functions/meta-embedded-signup/index.ts`).
- [ ] Frontend (deploy): `VITE_META_COEXISTENCE_ENABLED=true` — já está
  em `.env.example`; precisa estar no ambiente de produção também.
- [ ] Publicar frontend + funções e confirmar que o deploy subiu com o
  commit `7f1dc1c`.

## 4. Teste piloto com um número real (não pular)

Usar um número real no WhatsApp Business, de preferência o seu, e pedir a
outra pessoa que envie os arquivos — o teste só vale com arquivo enviado
de outro número.

- [ ] Conectar pelo fluxo "Já uso WhatsApp Business" e aceitar as duas
  sincronizações (contatos e histórico) quando a Meta pedir.
- [ ] Aguardar a confirmação: a conexão fica pendente até o webhook de
  histórico confirmar a sincronização (tabela
  `whatsapp_coexistence_setup`).
- [ ] Antes de conectar, avisar o dono do número sobre os efeitos que a
  Meta informa: mensagens temporárias, visualização única e listas de
  transmissão podem mudar, e aparelhos vinculados podem ser desconectados.
- [ ] Enviar de outro número, um de cada vez, e conferir no Drive:
  - [ ] imagem — chegou, abre e está na pasta certa?
  - [ ] vídeo — chegou, abre e está na pasta certa?
  - [ ] áudio — chegou, abre e está na pasta certa?
  - [ ] documento — chegou, abre e está na pasta certa?
- [ ] Confirmar que o número continua funcionando normalmente no aplicativo
  WhatsApp Business para falar com os clientes (ex.: o caso do advogado
  que pede documento, áudio, imagem ou vídeo na conversa de sempre).
- [ ] Se alguma falha for ambígua, **não repetir a solicitação
  automaticamente** — investigar nos logs / página de arquivos antes de
  tentar de novo.

## 5. Segundo cliente independente (antes da abertura geral)

- [ ] Repetir o teste com um segundo cliente, com conta Meta e Google
  próprias, sem intervenção técnica.
- [ ] Confirmar o isolamento: cada cliente só vê as próprias conexões,
  regras, arquivos e logs.
- [ ] Testar cancelamento, pop-up bloqueado e reconexão.

## 6. Só então abrir para todos

- [ ] Simular interrupção antes e durante o upload e confirmar a
  recuperação automática sem duplicação.
- [ ] Em ambiente de teste do Stripe, validar assinatura, cobrança,
  inadimplência, cancelamento e renovação.
- [ ] Revisar política de privacidade, termos, exclusão de dados e canal
  de suporte antes da abertura comercial.

## Critério de liberação

A coexistência só está liberada para todos os clientes quando os itens 1 a
5 estiverem marcados. O item 6 cobre a abertura comercial completa. Se
qualquer teste do item 4 falhar, voltar ao item 2/3 antes de tentar de novo
— não abrir para clientes com o piloto falhando.
