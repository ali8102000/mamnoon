-- A timed-out HTTP request may already have been accepted by Expo even when
-- Supabase never receives the response. Retrying it can deliver the same push twice.
-- Treat this ambiguous outcome as terminal instead of automatically resending it.
DO $migration$
DECLARE
  v_definition text;
  v_old text := 'else update public.push_delivery_outbox set status = ''queued'', next_attempt_at = now() + make_interval(secs => least(300, 15 * power(2, greatest(r.attempts - 1, 0))::integer)), http_request_id = null, submitted_at = null, last_error = ''Expo request timed out; retry scheduled'', updated_at = now() where id = r.id; end if; end if; continue;';
  v_new text := 'else update public.push_delivery_outbox set status = ''failed'', http_request_id = null, submitted_at = null, last_error = ''Expo response timed out; delivery outcome unknown; not retried to prevent duplicate'', updated_at = now() where id = r.id; end if; end if; continue;';
BEGIN
  SELECT pg_get_functiondef('public.process_mamnoon_push_outbox()'::regprocedure)
    INTO v_definition;
  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Expected Expo timeout retry branch was not found; aborting migration';
  END IF;
  IF position(v_old IN substring(v_definition FROM position(v_old IN v_definition) + length(v_old))) > 0 THEN
    RAISE EXCEPTION 'Multiple Expo timeout retry branches found; aborting migration';
  END IF;
  EXECUTE replace(v_definition, v_old, v_new);
END
$migration$;