-- Expo Push API expects a batch array, even for a single notification.
-- Preserve the existing ticket/receipt handling and change only the request envelope.
DO $migration$
DECLARE
  v_definition text;
  v_old text := 'body := r.payload,';
  v_new text := 'body := jsonb_build_array(r.payload),';
BEGIN
  SELECT pg_get_functiondef('public.process_mamnoon_push_outbox()'::regprocedure)
    INTO v_definition;

  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Expected push send payload expression was not found; aborting migration';
  END IF;

  IF position(v_old IN substring(v_definition FROM position(v_old IN v_definition) + length(v_old))) > 0 THEN
    RAISE EXCEPTION 'Multiple push payload expressions found; aborting migration';
  END IF;

  EXECUTE replace(v_definition, v_old, v_new);
END
$migration$;
