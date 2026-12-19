-- =====================================================
-- Migration 045: Etapa 2 (busca e resumo por cliente)
-- Apenas operações ADD. Feature flag desligada por padrão:
-- produção continua exatamente como hoje até ligar por usuário.
-- Depende da 044 aplicada (contacts/organizer_status) para o
-- agrupamento por contato nomeado; sem ela a tela degrada para
-- telefone/remetente. Aplicar junto do passo manual do Supabase.
-- =====================================================

-- Flag própria (só leitura): não obriga ligar a reorganização no
-- Drive (organizer_enabled, Etapa 1) para ver a página do cliente.
ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS client_pages_enabled BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.user_settings.client_pages_enabled IS
  'Opt-in Etapa 2: página do cliente, busca por conteúdo extraído e resumo semanal. Default false.';

-- Agrupamento por cliente e linha do tempo.
CREATE INDEX IF NOT EXISTS idx_media_files_user_sender_phone
  ON public.media_files(user_id, sender_phone);
CREATE INDEX IF NOT EXISTS idx_media_files_user_received_at
  ON public.media_files(user_id, received_at DESC);

-- Busca por conteúdo extraído (nome, valor, data nos campos JSONB).
CREATE INDEX IF NOT EXISTS idx_media_extractions_extracted_fields_gin
  ON public.media_extractions USING GIN (extracted_fields);
