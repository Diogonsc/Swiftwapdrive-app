-- =====================================================
-- Swiftwapdrive — Integração API Meta WhatsApp
-- =====================================================

-- Adiciona campos Meta na tabela whatsapp_connections
ALTER TABLE public.whatsapp_connections
  ADD COLUMN IF NOT EXISTS meta_phone_number_id TEXT,
  ADD COLUMN IF NOT EXISTS meta_waba_id TEXT,
  ADD COLUMN IF NOT EXISTS meta_access_token TEXT,
  ADD COLUMN IF NOT EXISTS meta_token_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS meta_webhook_verify_token TEXT;

-- Atualiza provider para indicar origem
UPDATE public.whatsapp_connections
SET provider = 'meta'
WHERE meta_phone_number_id IS NOT NULL;

-- Índice para busca pelo phone_number_id da Meta (usado no webhook)
CREATE INDEX IF NOT EXISTS idx_whatsapp_connections_meta_phone_id
  ON public.whatsapp_connections (meta_phone_number_id)
  WHERE meta_phone_number_id IS NOT NULL;

COMMENT ON COLUMN public.whatsapp_connections.meta_phone_number_id IS
  'ID do número de telefone na Meta Cloud API';
COMMENT ON COLUMN public.whatsapp_connections.meta_waba_id IS
  'WhatsApp Business Account ID na Meta';
COMMENT ON COLUMN public.whatsapp_connections.meta_access_token IS
  'Token de acesso permanente (System User Token) da Meta';
