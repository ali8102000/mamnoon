-- Prevent legacy tokens without an explicit app variant from receiving
-- provider notifications in multiple role-specific apps.
DO $migration$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  v_old := 'AND (v_target_variant IS NULL OR coalesce(t.app_variant, v_target_variant) = v_target_variant)';
  v_new := 'AND (v_target_variant IS NULL OR t.app_variant = v_target_variant)';
  v_definition := pg_get_functiondef('public.enqueue_notification_push()'::regprocedure);

  IF position(v_old IN v_definition) > 0 THEN
    v_definition := replace(v_definition, v_old, v_new);
    EXECUTE v_definition;
  ELSIF position(v_new IN v_definition) = 0 THEN
    RAISE EXCEPTION 'enqueue_notification_push app_variant guard was not found';
  END IF;

  v_old := 'AND coalesce(t.app_variant, NEW.provider_role) = NEW.provider_role';
  v_new := 'AND t.app_variant = NEW.provider_role';
  v_definition := pg_get_functiondef('public.enqueue_request_offer_push()'::regprocedure);

  IF position(v_old IN v_definition) > 0 THEN
    v_definition := replace(v_definition, v_old, v_new);
    EXECUTE v_definition;
  ELSIF position(v_new IN v_definition) = 0 THEN
    RAISE EXCEPTION 'enqueue_request_offer_push app_variant guard was not found';
  END IF;
END;
$migration$;
