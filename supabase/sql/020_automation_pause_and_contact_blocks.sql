-- =====================================================
-- 020 - Pausa por conexão + bloqueio por contato
-- SwiftWapDrive
-- =====================================================

-- -------------------------
-- 1) Pausa por conexão WhatsApp
-- -------------------------
ALTER TABLE public.whatsapp_connections
  ADD COLUMN IF NOT EXISTS automation_paused BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS automation_paused_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS automation_pause_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_whatsapp_connections_paused
  ON public.whatsapp_connections (user_id, automation_paused)
  WHERE automation_paused = TRUE;

-- -------------------------
-- 2) Enum de regra de contato
-- -------------------------
DO $$ BEGIN
  CREATE TYPE public.contact_sync_rule AS ENUM ('block', 'allow');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- -------------------------
-- 3) Tabela de bloqueio por contato
-- -------------------------
CREATE TABLE IF NOT EXISTS public.contact_sync_blocks (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                 UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  whatsapp_connection_id  UUID REFERENCES public.whatsapp_connections(id) ON DELETE CASCADE,
  sender_phone_normalized TEXT NOT NULL,
  sender_display_name     TEXT,
  rule                    public.contact_sync_rule NOT NULL DEFAULT 'block',
  reason                  TEXT,
  blocked_until           TIMESTAMPTZ,
  source                  TEXT NOT NULL DEFAULT 'manual',
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by              UUID REFERENCES auth.users(id),

  CONSTRAINT contact_sync_blocks_phone_chk
    CHECK (sender_phone_normalized ~ '^[0-9]{8,15}$')
);

-- -------------------------
-- 4) Índices (incluindo parciais)
-- -------------------------
CREATE UNIQUE INDEX IF NOT EXISTS uq_contact_blocks_global
  ON public.contact_sync_blocks (user_id, sender_phone_normalized)
  WHERE whatsapp_connection_id IS NULL AND rule = 'block';

CREATE UNIQUE INDEX IF NOT EXISTS uq_contact_blocks_per_connection
  ON public.contact_sync_blocks (user_id, whatsapp_connection_id, sender_phone_normalized)
  WHERE whatsapp_connection_id IS NOT NULL AND rule = 'block';

-- blocked_until avaliado em runtime na RPC (NOW() não é IMMUTABLE em índice parcial)
CREATE INDEX IF NOT EXISTS idx_contact_blocks_lookup
  ON public.contact_sync_blocks (user_id, sender_phone_normalized, whatsapp_connection_id)
  WHERE rule = 'block';

CREATE INDEX IF NOT EXISTS idx_contact_blocks_user_id
  ON public.contact_sync_blocks (user_id);

DROP TRIGGER IF EXISTS trg_contact_sync_blocks_updated_at ON public.contact_sync_blocks;
CREATE TRIGGER trg_contact_sync_blocks_updated_at
  BEFORE UPDATE ON public.contact_sync_blocks
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- -------------------------
-- 5) Novo valor no enum sync_status
-- -------------------------
ALTER TYPE public.sync_status ADD VALUE IF NOT EXISTS 'skipped';

-- -------------------------
-- 6) RPC principal de validação
-- -------------------------
CREATE OR REPLACE FUNCTION public.check_media_automation_allowed(
  p_user_id       UUID,
  p_connection_id UUID,
  p_sender_phone  TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_phone    TEXT;
  v_sub      RECORD;
  v_settings RECORD;
  v_conn     RECORD;
  v_block    RECORD;
BEGIN
  v_phone := regexp_replace(COALESCE(p_sender_phone, ''), '\D', '', 'g');
  IF length(v_phone) < 8 THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'layer',   'invalid_phone',
      'reason',  'Número de telefone inválido'
    );
  END IF;

  SELECT is_active, manually_disabled
  INTO v_sub
  FROM public.subscriptions
  WHERE user_id = p_user_id
  LIMIT 1;

  IF v_sub IS NOT NULL AND (v_sub.manually_disabled OR NOT v_sub.is_active) THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'layer',   'subscription',
      'reason',  'Conta desativada ou assinatura inativa'
    );
  END IF;

  SELECT auto_sync_enabled
  INTO v_settings
  FROM public.user_settings
  WHERE user_id = p_user_id
  LIMIT 1;

  IF v_settings.auto_sync_enabled IS FALSE THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'layer',   'global',
      'reason',  'Sincronização automática desativada nas configurações'
    );
  END IF;

  SELECT automation_paused
  INTO v_conn
  FROM public.whatsapp_connections
  WHERE id = p_connection_id
    AND user_id = p_user_id;

  IF v_conn.automation_paused IS TRUE THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'layer',   'connection',
      'reason',  'Automação pausada para este número WhatsApp'
    );
  END IF;

  SELECT id, reason
  INTO v_block
  FROM public.contact_sync_blocks
  WHERE user_id = p_user_id
    AND rule = 'block'
    AND sender_phone_normalized = v_phone
    AND (blocked_until IS NULL OR blocked_until > NOW())
    AND (
      whatsapp_connection_id IS NULL
      OR whatsapp_connection_id = p_connection_id
    )
  ORDER BY whatsapp_connection_id NULLS LAST
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'allowed',  false,
      'layer',    'contact',
      'reason',   COALESCE(v_block.reason, 'Contato bloqueado'),
      'block_id', v_block.id
    );
  END IF;

  RETURN jsonb_build_object('allowed', true);
END;
$$;

REVOKE ALL ON FUNCTION public.check_media_automation_allowed(UUID, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_media_automation_allowed(UUID, UUID, TEXT)
  TO service_role;

-- -------------------------
-- 7) RLS na tabela contact_sync_blocks
-- -------------------------
ALTER TABLE public.contact_sync_blocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own contact blocks" ON public.contact_sync_blocks;
CREATE POLICY "Users manage own contact blocks"
  ON public.contact_sync_blocks
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins read contact blocks" ON public.contact_sync_blocks;
CREATE POLICY "Admins read contact blocks"
  ON public.contact_sync_blocks
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Service role full access contact blocks" ON public.contact_sync_blocks;
CREATE POLICY "Service role full access contact blocks"
  ON public.contact_sync_blocks
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
