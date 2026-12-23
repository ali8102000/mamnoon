-- Keep staffing-resumed notifications customer-scoped after strict role routing.
DO $migration$
DECLARE
  v_definition text;
  v_old text := $old$'large_vehicle_searching','worker_service_price_offer',$old$;
  v_new text := $new$'large_vehicle_searching','worker_service_price_offer','request_staffing_resumed',$new$;
BEGIN
  v_definition := pg_get_functiondef('public.enqueue_notification_push()'::regprocedure);
  IF position(v_old IN v_definition) > 0 THEN
    v_definition := replace(v_definition, v_old, v_new);
    EXECUTE v_definition;
  ELSIF position(v_new IN v_definition) = 0 THEN
    RAISE EXCEPTION 'request_staffing_resumed customer routing was not found';
  END IF;
END;
$migration$;
