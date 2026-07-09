-- =====================================================
-- Migration 024: Checklists de documentos por contato (Fase 4)
-- =====================================================
-- Apenas operações ADD.

CREATE TABLE IF NOT EXISTS public.contact_document_checklists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_phone_normalized TEXT NOT NULL
    CHECK (sender_phone_normalized ~ '^[0-9]{8,15}$'),
  sender_display_name TEXT,
  case_label TEXT NOT NULL DEFAULT 'Padrão',
  required_categories public.document_category[] NOT NULL,
  whatsapp_reminder_enabled BOOLEAN NOT NULL DEFAULT false,
  last_reminder_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT contact_document_checklists_unique_case
    UNIQUE (user_id, sender_phone_normalized, case_label)
);

COMMENT ON TABLE public.contact_document_checklists IS
  'Checklist de documentos exigidos por contato/caso (Fase 4 — camada de IA).';

CREATE INDEX IF NOT EXISTS idx_contact_document_checklists_user_id
  ON public.contact_document_checklists(user_id);

CREATE INDEX IF NOT EXISTS idx_contact_document_checklists_phone
  ON public.contact_document_checklists(user_id, sender_phone_normalized);

DROP TRIGGER IF EXISTS trg_contact_document_checklists_updated_at ON public.contact_document_checklists;
CREATE TRIGGER trg_contact_document_checklists_updated_at
  BEFORE UPDATE ON public.contact_document_checklists
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.contact_document_checklists ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'contact_document_checklists'
      AND policyname = 'Users manage own document checklists'
  ) THEN
    CREATE POLICY "Users manage own document checklists"
      ON public.contact_document_checklists
      FOR ALL TO authenticated
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'contact_document_checklists'
      AND policyname = 'Service role full access document checklists'
  ) THEN
    CREATE POLICY "Service role full access document checklists"
      ON public.contact_document_checklists
      FOR ALL TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'contact_document_checklists'
      AND policyname = 'Admins view all document checklists'
  ) THEN
    CREATE POLICY "Admins view all document checklists"
      ON public.contact_document_checklists
      FOR SELECT TO authenticated
      USING (public.has_role(auth.uid(), 'admin'));
  END IF;
END
$$;
