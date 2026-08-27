-- Rate limit atômico: COUNT + INSERT na mesma transação, com advisory lock
-- para serializar concorrência por (user_id, action).

CREATE OR REPLACE FUNCTION public.check_and_record_rate_limit(
  p_user_id uuid,
  p_action text,
  p_max_requests int,
  p_window_seconds int
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  -- Namespace 829314701 evita colisão com pg_advisory_lock de process-media.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    829314701,
    hashtext(p_user_id::text || chr(31) || p_action)
  );

  SELECT COUNT(*)::integer
  INTO v_count
  FROM public.rate_limit_events
  WHERE user_id = p_user_id
    AND action = p_action
    AND created_at >= now() - make_interval(secs => p_window_seconds);

  IF v_count >= p_max_requests THEN
    RETURN false;
  END IF;

  INSERT INTO public.rate_limit_events (user_id, action)
  VALUES (p_user_id, p_action);

  RETURN true;
END;
$$;

COMMENT ON FUNCTION public.check_and_record_rate_limit(uuid, text, int, int) IS
  'Rate limit atômico por usuário/ação. true = dentro do limite (evento gravado); false = excedido.';

REVOKE ALL ON FUNCTION public.check_and_record_rate_limit(uuid, text, int, int)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_record_rate_limit(uuid, text, int, int)
  TO service_role;
