-- =====================================================
-- Migration 022: Camada de IA & Extração de Dados
-- =====================================================
-- Executar manualmente em STAGING antes de produção.
-- Apenas operações ADD — não altera colunas/tabelas existentes
-- além de novas colunas nullable e defaults seguros.
--
-- Escopo desta migration:
--   - Enums: document_category, extraction_status
--   - Tabela: media_extractions (1:1 com media_files)
--   - Colunas novas em media_files (desnormalização para filtros)
--   - Feature flag em user_settings (ai_extraction_enabled)
--   - RLS para media_extractions
--
-- O disparo assíncrono para extract-media-data (trigger AFTER UPDATE
-- em media_files.status) será adicionado em migration/etapa separada,
-- após validação deste schema em staging.
-- =====================================================

-- =========================
-- ENUMS
-- =========================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'document_category') THEN
    CREATE TYPE public.document_category AS ENUM (
      'identification',       -- RG, CNH, CPF
      'financial_receipt',    -- comprovante de transferência/PIX, boleto pago
      'proof_of_residence',   -- comprovante de residência
      'contract',             -- contrato
      'invoice',              -- nota fiscal
      'other'                 -- outro / não classificado
    );
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'extraction_status') THEN
    CREATE TYPE public.extraction_status AS ENUM (
      'pending',
      'processing',
      'completed',
      'failed',
      'low_confidence'
    );
  END IF;
END
$$;

-- =========================
-- FEATURE FLAG (user_settings)
-- =========================

ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS ai_extraction_enabled BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.user_settings.ai_extraction_enabled IS
  'Opt-in por usuário para extração/classificação de documentos via IA. Default false mantém comportamento atual.';

-- =========================
-- DESNORMALIZAÇÃO (media_files)
-- =========================

ALTER TABLE public.media_files
  ADD COLUMN IF NOT EXISTS document_category public.document_category;

ALTER TABLE public.media_files
  ADD COLUMN IF NOT EXISTS extraction_status public.extraction_status;

COMMENT ON COLUMN public.media_files.document_category IS
  'Categoria classificada (desnormalizada de media_extractions para filtros rápidos).';

COMMENT ON COLUMN public.media_files.extraction_status IS
  'Status da extração (desnormalizado de media_extractions para filtros rápidos).';

-- =========================
-- TABELA media_extractions
-- =========================

CREATE TABLE IF NOT EXISTS public.media_extractions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  media_file_id UUID NOT NULL
    REFERENCES public.media_files(id) ON DELETE CASCADE,
  user_id UUID NOT NULL
    REFERENCES auth.users(id) ON DELETE CASCADE,

  document_category public.document_category,
  confidence_score NUMERIC(4, 3)
    CHECK (confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1)),
  extracted_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
  extraction_status public.extraction_status NOT NULL DEFAULT 'pending',

  error_message TEXT,
  model_used TEXT,

  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT media_extractions_media_file_id_unique UNIQUE (media_file_id)
);

COMMENT ON TABLE public.media_extractions IS
  'Resultado da classificação e extração de campos por arquivo (1:1 com media_files).';
COMMENT ON COLUMN public.media_extractions.extracted_fields IS
  'Campos extraídos por categoria; schema varia conforme document_category. Dado sensível — coberto por RLS.';
COMMENT ON COLUMN public.media_extractions.confidence_score IS
  'Confiança da classificação/extração (0–1), retornada pelo modelo de visão.';
COMMENT ON COLUMN public.media_extractions.model_used IS
  'Nome/versão do modelo usado (auditoria e comparação de custo/qualidade).';

-- =========================
-- ÍNDICES
-- =========================

CREATE INDEX IF NOT EXISTS idx_media_extractions_user_id
  ON public.media_extractions(user_id);

CREATE INDEX IF NOT EXISTS idx_media_extractions_extraction_status
  ON public.media_extractions(extraction_status);

CREATE INDEX IF NOT EXISTS idx_media_extractions_document_category
  ON public.media_extractions(document_category)
  WHERE document_category IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_media_extractions_created_at
  ON public.media_extractions(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_media_files_document_category
  ON public.media_files(document_category)
  WHERE document_category IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_media_files_extraction_status
  ON public.media_files(extraction_status)
  WHERE extraction_status IS NOT NULL;

-- =========================
-- RLS (media_extractions)
-- =========================

ALTER TABLE public.media_extractions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'media_extractions'
      AND policyname = 'Users manage own media extractions'
  ) THEN
    CREATE POLICY "Users manage own media extractions"
      ON public.media_extractions
      FOR ALL TO authenticated
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'media_extractions'
      AND policyname = 'Service role full access media extractions'
  ) THEN
    CREATE POLICY "Service role full access media extractions"
      ON public.media_extractions
      FOR ALL TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'media_extractions'
      AND policyname = 'Admins view all media extractions'
  ) THEN
    CREATE POLICY "Admins view all media extractions"
      ON public.media_extractions
      FOR SELECT TO authenticated
      USING (public.has_role(auth.uid(), 'admin'));
  END IF;
END
$$;
