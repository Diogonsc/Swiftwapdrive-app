-- Only new media (or a deliberately reprocessed legacy item) enter the retry queue.
-- The reserved Drive ID makes retrying an interrupted upload idempotent.
CREATE TABLE IF NOT EXISTS public.media_upload_attempts (
  media_file_id uuid PRIMARY KEY REFERENCES public.media_files(id) ON DELETE CASCADE,
  drive_file_id text,
  drive_account_id uuid REFERENCES public.google_drive_accounts(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.media_upload_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.media_upload_attempts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.media_upload_attempts TO service_role;

CREATE OR REPLACE FUNCTION public.queue_new_media_for_recovery()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.media_upload_attempts (media_file_id) VALUES (NEW.id)
    ON CONFLICT (media_file_id) DO NOTHING;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_queue_new_media_for_recovery ON public.media_files;
CREATE TRIGGER trg_queue_new_media_for_recovery AFTER INSERT ON public.media_files
FOR EACH ROW EXECUTE FUNCTION public.queue_new_media_for_recovery();
