-- The processor and media_upload_attempts must be deployed before this job.
CREATE OR REPLACE FUNCTION public.dispatch_media_recovery()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  item record;
  project_url text;
  service_key text;
BEGIN
  project_url := public.read_vault_secret('supabase_project_url');
  service_key := public.read_vault_secret('service_role_key');
  IF project_url IS NULL OR service_key IS NULL THEN
    RAISE EXCEPTION 'Media recovery secrets are unavailable';
  END IF;

  -- Edge invocations have a bounded lifetime; allow ample time for completion.
  UPDATE public.media_files m SET status = 'pending'
   FROM public.media_upload_attempts a
   WHERE a.media_file_id = m.id AND m.status = 'processing'
     AND m.last_attempt_at < now() - interval '30 minutes';

  FOR item IN
    SELECT m.id FROM public.media_files m
    JOIN public.media_upload_attempts a ON a.media_file_id = m.id
    WHERE m.status IN ('pending', 'failed')
      AND NOT COALESCE(m.is_permanent_failure, false)
      AND COALESCE(m.retry_count, 0) < 3
      AND COALESCE(m.last_attempt_at, a.created_at) < now() - interval '5 minutes'
    ORDER BY COALESCE(m.last_attempt_at, a.created_at)
    LIMIT 10
  LOOP
    PERFORM net.http_post(
      url := rtrim(project_url, '/') || '/functions/v1/process-media',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'Authorization', 'Bearer ' || service_key, 'apikey', service_key),
      body := jsonb_build_object('mediaFileId', item.id),
      timeout_milliseconds := 30000
    );
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.dispatch_media_recovery() FROM PUBLIC, anon, authenticated;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'media-recovery-every-5min';
SELECT cron.schedule('media-recovery-every-5min', '*/5 * * * *',
  'SELECT public.dispatch_media_recovery()');
