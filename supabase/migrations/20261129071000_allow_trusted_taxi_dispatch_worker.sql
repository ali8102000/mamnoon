-- Allow the trusted pg_cron worker to run the same bounded provider lookup
-- used by authenticated clients. Do not relax the guard for anonymous API calls.
DO $migration$
DECLARE
  v_definition text;
  v_old text := $old$IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;$old$;
  v_new text := $new$IF auth.uid() IS NULL
     AND session_user <> 'postgres'
     AND COALESCE(current_setting('request.jwt.claim.role', true), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;$new$;
BEGIN
  SELECT pg_get_functiondef(
    'public.find_nearby_drivers(numeric,numeric,text,numeric,integer)'::regprocedure
  ) INTO v_definition;

  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION 'expected_auth_guard_not_found_in_find_nearby_drivers';
  END IF;

  EXECUTE replace(v_definition, v_old, v_new);
END;
$migration$;
