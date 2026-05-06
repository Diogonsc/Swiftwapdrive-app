<p align="center">
  <img src="https://swiftwapdrive.com.br/logo.png" alt="SwiftWapDrive" width="60" />
</p>

<h1 align="center">SwiftWapDrive</h1>

<p align="center">
  Receba arquivos no WhatsApp e salve tudo automaticamente no seu Google Drive.<br/>
  Sem baixar, sem organizar manualmente, sem perder tempo.
</p>

<p align="center">
  <a href="https://site.swiftwapdrive.com.br">Site</a> ·
  <a href="https://site.swiftwapdrive.com.br/#preco">Planos</a> ·
  <a href="https://site.swiftwapdrive.com.br/central-de-ajuda">Central de Ajuda</a>
</p>

<br/>

![SwiftWapDrive — hero](./doc/hero.png)

---

## O que é

SwiftWapDrive é um SaaS brasileiro que conecta o **WhatsApp Business** ao **Google Drive** usando a **API oficial Meta (WhatsApp Cloud API)** e sincroniza automaticamente os arquivos recebidos — imagens, vídeos, áudios e documentos — organizando-os em pastas por remetente, data e tipo, sem intervenção manual.

O cliente envia um arquivo para o **mesmo número WhatsApp Business** que você já usa → o SwiftWapDrive recebe o evento pela Cloud API, processa e salva no Drive em segundos → uma notificação pode confirmar que o arquivo está disponível.

> **Legado / opcional:** integrações baseadas em **Twilio** (por exemplo subaccounts com número dedicado) podem coexistir em cenários de migração ou clientes específicos; o fluxo principal descrito no produto é **Meta direto**.

---

## Funcionalidades

### Core
- **Sync automático** — arquivos recebidos no WhatsApp são enviados ao Google Drive sem ação do usuário
- **Organização inteligente de pastas** — estrutura configurável: por remetente / data / tipo de arquivo (5 layouts disponíveis)
- **Renomeação inteligente** — nome legível gerado automaticamente: `João_Silva_2025-05-03_1423_001.jpg`
- **Suporte a todos os tipos de mídia** — imagens, vídeos, áudios e documentos (PDF, DOCX, etc.)
- **Reprocessamento de falhas** — arquivos com erro podem ser reprocessados manualmente pelo dashboard

### Integrações
- **WhatsApp Cloud API (Meta)** — webhook `whatsapp-webhook`, token de sistema e Phone Number ID por conta
- **Twilio (opcional / legado)** — funções `twilio-provision-number` e `twilio-deprovision-number` para modelo por subaccount e número dedicado
- **Google Drive OAuth2** — conexão segura com refresh token automático
- **Múltiplas conexões** — suporte a vários números WhatsApp e várias contas Google Drive por usuário
- **Regras de roteamento** — definir qual conexão WhatsApp envia para qual conta do Drive, por tipo de arquivo

### Produto
- **Dashboard em tempo real** — métricas de arquivos processados, status das conexões e logs de atividade
- **Push notifications PWA** — notificação nativa no OS quando um arquivo é salvo (funciona com app fechado)
- **PWA instalável** — funciona como app nativo no Android, iOS e desktop
- **Onboarding guiado** — wizard de configuração em menos de 2 minutos
- **Controle de plano** — limites mensais por arquivo, contador de uso, aviso de excedente
- **Monitoramento de saúde** — health check automático das integrações com alertas por e-mail
- **Painel administrativo** — gestão de usuários, financeiro, logs e configurações globais

---

## Stack técnica

### Frontend
| Tecnologia | Uso |
|---|---|
| React 18 + TypeScript | Interface e lógica de UI |
| Vite + vite-plugin-pwa | Build e PWA (injectManifest + Workbox) |
| Tailwind CSS + shadcn/ui | Design system e componentes |
| React Router v6 | Navegação SPA |
| TanStack Query | Cache e sincronização de estado servidor |
| Supabase JS v2 | Acesso ao banco e autenticação |

### Backend
| Tecnologia | Uso |
|---|---|
| Supabase Edge Functions (Deno) | API serverless — cada função é um caso de uso |
| PostgreSQL + RLS | Banco de dados com segurança por linha por usuário |
| Meta WhatsApp Cloud API | Webhooks JSON + assinatura `x-hub-signature-256` quando `META_APP_SECRET` está definido |
| Twilio WhatsApp API (opcional) | Recepção legada via webhook com assinatura Twilio |
| Google Drive API v3 | Upload, criação de pastas e OAuth2 |
| Stripe | Checkout, assinaturas e webhooks de pagamento |
| Resend | Alertas de saúde por e-mail |
| Web Push (VAPID) | Push notifications nativas sem dependência externa |

### Infraestrutura
| Tecnologia | Uso |
|---|---|
| Supabase | Banco, auth, storage, Edge Functions |
| Vercel | Deploy do frontend (SPA) |
| Meta Developers / Business Suite | App, WABA, token permanente e webhook da Cloud API |
| Twilio Subaccounts (opcional) | Número WhatsApp dedicado por cliente onde esse modelo for usado |

---

## Arquitetura

```
WhatsApp (usuário final)
    │  envia arquivo para o número Business do cliente
    ▼
Meta WhatsApp Cloud API (webhook configurado no app)
    │  POST JSON · verificação opcional HMAC-SHA256 (cabeçalho Meta)
    ▼
whatsapp-webhook (Edge Function)
    │  insere media_files (status: pending)
    │  invoca →
    ▼
process-media (Edge Function)
    ├── baixa mídia na Graph API (Bearer) — legado Twilio quando aplicável
    ├── renova token Google se necessário
    ├── cria/reutiliza estrutura de pastas (cache + advisory lock)
    ├── faz upload para o Google Drive
    ├── atualiza media_files (status: completed)
    ├── incrementa contador de uso do plano
    ├── registra em sync_logs
    └── dispara send-push → Push notification no browser do usuário
```

### Edge Functions

| Função | Descrição |
|---|---|
| `whatsapp-webhook` | Recebe eventos da **Meta Cloud API** (GET challenge + POST), valida assinatura quando configurado, enfileira mídia |
| `process-media` | Obtém URL da mídia na Graph API, baixa com Bearer, faz upload ao Drive, atualiza status |
| `reprocess-media` | Reprocessa arquivos com falha manualmente |
| `google-oauth` | Fluxo OAuth2 (authorize / callback / refresh) |
| `twilio-provision-number` | Provisiona número WhatsApp dedicado via Twilio Subaccount |
| `twilio-deprovision-number` | Remove número e libera recursos Twilio |
| `whatsapp-test-connection` | Valida token + Phone Number ID na Graph API (Meta) |
| `whatsapp-verify-status` | Verifica status do número na Graph API e atualiza conexão no banco |
| `send-push` | Criptografia Web Push (RFC 8291 + VAPID) e entrega de notificações |
| `health-check` | Verifica saúde das integrações e registra estado |
| `send-health-alert` | Dispara alerta por e-mail com cooldown |
| `create-checkout-session` | Cria sessão Stripe para upgrade de plano |
| `stripe-webhook` | Processa eventos de pagamento e atualiza assinatura |
| `admin-get-stripe-subscription` | Consulta assinatura Stripe no painel admin |

---

## Banco de dados

### Tabelas principais

| Tabela | Descrição |
|---|---|
| `connections` | Conexão legada WhatsApp + Drive por usuário |
| `whatsapp_connections` | Conexões WhatsApp múltiplas (multi-número) |
| `google_drive_accounts` | Contas Google Drive múltiplas por usuário |
| `media_routing_rules` | Regras de roteamento WhatsApp → Drive por tipo |
| `media_files` | Registro de cada arquivo recebido e seu status de sync |
| `sync_logs` | Log auditável de todas as ações de processamento |
| `user_settings` | Configurações de sync, organização e notificações |
| `subscriptions` | Plano ativo, limites e uso mensal |
| `plan_definitions` | Definição dos planos (Starter / Profissional / Scale) |
| `push_subscriptions` | Endpoints de push notification por dispositivo |
| `drive_folder_cache` | Cache de IDs de pasta para evitar chamadas redundantes ao Drive |
| `integration_health_logs` | Histórico de saúde das integrações |
| `user_roles` | Papéis de acesso (admin / user) |

### Padrões de banco
- **RLS em todas as tabelas** — acesso restrito por `auth.uid()` com políticas `service_role` para as Edge Functions
- **Idempotência** — índice único em `(whatsapp_message_id, user_id)` evita processamento duplicado
- **Advisory locks** — `pg_advisory_lock` por usuário evita criação paralela de pastas no Drive
- **Cache de pastas** — `drive_folder_cache` com upsert por `(user_id, google_account_id, folder_path)`

---

## Planos

| | Starter | Profissional | Scale |
|---|:---:|:---:|:---:|
| Preço/mês | R$ 59 | R$ 97 | R$ 247 |
| Arquivos inclusos | 80 | 200 | 600 |
| Excedente | R$ 0,25/arquivo | R$ 0,25/arquivo | R$ 0,25/arquivo |
| Números WhatsApp | 1 | 1 | ilimitado |
| Contas Google Drive | 1 | 1 | ilimitado |

---

## Configuração local

### Pré-requisitos

- Node.js 18+ e npm
- Conta Supabase (projeto criado)
- App **Meta for Developers** com produto WhatsApp e Cloud API habilitados (fluxo principal)
- Conta **Twilio** apenas se for usar o provisionamento legado por subaccount
- Projeto no Google Cloud com Google Drive API habilitada
- Conta Stripe (para fluxo de pagamento)

### Instalação

```bash
# 1. Clone o repositório
git clone https://github.com/seu-usuario/swiftwapdrive.git
cd swiftwapdrive

# 2. Instale as dependências
npm install

# 3. Configure as variáveis de ambiente
cp .env.example .env
# Preencha as variáveis no .env (ver seção abaixo)

# 4. Execute as migrations no Supabase SQL Editor
# (arquivos em supabase/sql/ — rodar em ordem numérica: 001 → 019)

# 5. Inicie o servidor de desenvolvimento
npm run dev
```

### Variáveis de ambiente

```env
# Supabase
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...

# Push Notifications (VAPID)
VITE_VAPID_PUBLIC_KEY=BEl8Xp2...
```

### Secrets das Edge Functions (Supabase Dashboard → Settings → Edge Functions)

```
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET

# WhatsApp — API Meta (Cloud API) — fluxo principal
META_APP_ID
META_APP_SECRET
META_WEBHOOK_VERIFY_TOKEN
META_ACCESS_TOKEN      # opcional: fallback global se o token não estiver só na linha da conexão

# WhatsApp — Twilio (somente se usar integração Twilio)
TWILIO_ACCOUNT_SID
TWILIO_AUTH_TOKEN

STRIPE_SECRET_KEY
STRIPE_WEBHOOK_SECRET
RESEND_API_KEY
VAPID_PUBLIC_KEY
VAPID_PRIVATE_KEY
VAPID_SUBJECT          # ex: mailto:suporte@swiftwapdrive.com.br
```

### Gerar chaves VAPID (uma única vez)

```bash
npx web-push generate-vapid-keys
```

---

## Deploy

### Frontend (Vercel)

```bash
npm run build
# Deploy via Vercel CLI ou conecte o repositório no painel Vercel
```

Configurar as variáveis `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `VITE_VAPID_PUBLIC_KEY` nas Environment Variables do projeto Vercel.

### Edge Functions (Supabase)

```bash
# Deploy de todas as funções
supabase functions deploy

# Deploy de uma função específica
supabase functions deploy process-media
supabase functions deploy send-push
```

---

## Scripts disponíveis

```bash
npm run dev          # Servidor de desenvolvimento (porta 8080)
npm run build        # Build de produção com PWA
npm run preview      # Preview do build local
npm run lint         # ESLint
npm run test         # Testes unitários (Vitest)
npm run test:watch   # Testes em modo watch
```

---

## Estrutura do projeto

```
SwiftWapDrive/
├── src/
│   ├── components/
│   │   ├── admin/          # Componentes do painel administrativo
│   │   ├── auth/           # ProtectedRoute, AdminRoute
│   │   ├── dashboard/      # Métricas, atividade, visualização de fluxo
│   │   ├── layout/         # AppLayout, Sidebar, Header, MobileNav
│   │   ├── onboarding/     # Wizard de configuração inicial
│   │   ├── pwa/            # InstallBanner, PushNotificationToggle
│   │   ├── ui/             # shadcn/ui + componentes customizados
│   │   └── whatsapp/       # WhatsAppConnectButton
│   ├── contexts/           # AuthContext
│   ├── hooks/              # useConnections, usePushNotification, usePWAInstall
│   ├── pages/              # Dashboard, Files, Logs, Settings, Admin/*
│   ├── services/           # adminQueries
│   ├── types/              # database.ts (tipos gerados do Supabase)
│   └── sw.ts               # Service Worker customizado (Workbox + Push)
├── supabase/
│   ├── functions/          # Edge Functions (uma pasta por função)
│   └── sql/                # Migrations (001 → 019)
├── public/                 # Assets estáticos (ícones PWA, logo)
└── doc/                    # Documentação técnica e OpenAPI spec
```

---

## Segurança

- **RLS (Row Level Security)** em todas as tabelas — nenhum dado cruza entre usuários
- **Validação de webhook** — assinatura **Meta** (`x-hub-signature-256`) quando `META_APP_SECRET` está definido; integrações **Twilio** legadas continuam usando `x-twilio-signature` onde aplicável
- **Tokens OAuth2 criptografados** no banco — nunca expostos ao frontend
- **Refresh automático** de tokens Google antes do upload
- **VAPID** para push notifications — sem servidor de push proprietário
- **Planos aplicados server-side** — limites validados na Edge Function, não no frontend

---

## Licença

Proprietário — todos os direitos reservados © 2025 SwiftWapDrive.