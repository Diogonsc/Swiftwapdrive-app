-- Track one-shot Meta synchronization requests without storing conversations or contacts.
CREATE TABLE IF NOT EXISTS public.whatsapp_coexistence_setup (
  connection_id uuid PRIMARY KEY REFERENCES public.whatsapp_connections(id) ON DELETE CASCADE,
  contacts_state text NOT NULL DEFAULT 'not_started' CHECK (contacts_state IN ('not_started', 'dispatching', 'accepted', 'failed')),
  contacts_request_id text,
  history_state text NOT NULL DEFAULT 'not_started' CHECK (history_state IN ('not_started', 'dispatching', 'accepted', 'failed')),
  history_request_id text,
  history_result text NOT NULL DEFAULT 'waiting' CHECK (history_result IN ('waiting', 'complete', 'declined', 'failed')),
  history_progress integer CHECK (history_progress BETWEEN 0 AND 100),
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.whatsapp_coexistence_setup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_coexistence_setup FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.whatsapp_coexistence_setup TO service_role;
COMMENT ON TABLE public.whatsapp_coexistence_setup IS 'Estado operacional da sincronização única da Meta; não armazena contatos ou conteúdo de conversas.';
