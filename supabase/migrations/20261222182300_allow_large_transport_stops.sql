-- Allow approved loading/unloading wait-time changes for large transport requests.
-- Round-trip pricing remains unavailable to large transport until its tariff is defined.
BEGIN;
CREATE OR REPLACE FUNCTION public.submit_trip_change_proposal(_request_id uuid,_change_type text,_payload jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE r public.service_requests%ROWTYPE; v_target uuid; v_id uuid; item jsonb; lat numeric; lng numeric;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
 IF _request_id IS NULL OR _change_type IS NULL OR _change_type NOT IN ('destination','second_destination','trip_options') OR _payload IS NULL OR jsonb_typeof(_payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'invalid_trip_change_payload'; END IF;
 SELECT * INTO r FROM public.service_requests WHERE id=_request_id FOR UPDATE;
 IF NOT FOUND OR r.status::text NOT IN ('accepted','in_progress') OR r.provider_id IS NULL THEN RAISE EXCEPTION 'active_accepted_trip_required'; END IF;
 UPDATE public.trip_change_proposals SET status='expired' WHERE request_id=_request_id AND status='pending' AND expires_at<=now();
 IF r.type::text='taxi' AND r.vehicle_category::text<>'large'
    AND (r.coupon_id IS NOT NULL OR COALESCE(r.payment_method,'cash')<>'cash') THEN
  RAISE EXCEPTION 'trip_change_after_coupon_or_electronic_payment_not_supported';
 END IF;
 IF auth.uid()=r.customer_id THEN v_target:=r.provider_id;
 ELSIF auth.uid()=r.provider_id THEN v_target:=r.customer_id;
 ELSE RAISE EXCEPTION 'trip_party_required'; END IF;
 IF r.type::text='service' THEN
  IF r.provider_role::text IS DISTINCT FROM 'worker' THEN
   RAISE EXCEPTION 'trip_change_requires_usta_provider';
  END IF;
  IF _change_type NOT IN ('second_destination','trip_options')
     OR NOT (_payload ? 'extra_work_hours' OR _payload ? 'extra_stops')
     OR (_payload - 'extra_work_hours' - 'extra_stops') <> '{}'::jsonb THEN
   RAISE EXCEPTION 'invalid_service_trip_change_fields';
  END IF;
 END IF;
 IF (_change_type='destination' OR (_change_type='trip_options' AND _payload ? 'dest_lat')) THEN
  IF length(trim(COALESCE(_payload->>'dest_text',''))) NOT BETWEEN 1 AND 300 OR jsonb_typeof(_payload->'dest_lat') IS DISTINCT FROM 'number' OR jsonb_typeof(_payload->'dest_lng') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'valid_destination_required'; END IF;
  lat:=(_payload->>'dest_lat')::numeric; lng:=(_payload->>'dest_lng')::numeric;
  IF lat NOT BETWEEN -90 AND 90 OR lng NOT BETWEEN -180 AND 180 THEN RAISE EXCEPTION 'destination_coordinates_out_of_range'; END IF;
 END IF;
 IF _change_type='second_destination' OR _payload ? 'extra_stops' THEN
  IF r.type::text NOT IN ('taxi','service') OR jsonb_typeof(_payload->'extra_stops') IS DISTINCT FROM 'array' OR jsonb_array_length(_payload->'extra_stops') NOT BETWEEN 1 AND 3 THEN RAISE EXCEPTION 'invalid_second_destination'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(_payload->'extra_stops') LOOP
   IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR length(trim(COALESCE(item->>'label',''))) NOT BETWEEN 1 AND 300 OR jsonb_typeof(item->'lat') IS DISTINCT FROM 'number' OR jsonb_typeof(item->'lng') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'invalid_extra_stop'; END IF;
   lat:=(item->>'lat')::numeric; lng:=(item->>'lng')::numeric;
   IF lat NOT BETWEEN -90 AND 90 OR lng NOT BETWEEN -180 AND 180 THEN RAISE EXCEPTION 'extra_stop_coordinates_out_of_range'; END IF;
  END LOOP;
 END IF;
 IF _payload ? 'extra_work_hours' THEN
  IF r.type::text<>'service'
     OR jsonb_typeof(_payload->'extra_work_hours') IS DISTINCT FROM 'number'
     OR (_payload->>'extra_work_hours')::numeric NOT BETWEEN 0.5 AND 8
     OR mod((_payload->>'extra_work_hours')::numeric,0.5)<>0 THEN
   RAISE EXCEPTION 'invalid_extra_work_hours';
  END IF;
 END IF;
 IF _payload ? 'trip_type' THEN
  IF r.type::text<>'taxi' OR r.vehicle_category::text='large' THEN RAISE EXCEPTION 'taxi_trip_type_not_supported'; END IF;
  IF _payload->>'trip_type' NOT IN ('one_way','round_trip','second_trip','stop') THEN RAISE EXCEPTION 'invalid_trip_type'; END IF;
 END IF;
 IF _payload ? 'extra_minutes' THEN
  IF r.type::text<>'taxi' THEN RAISE EXCEPTION 'taxi_stop_options_only'; END IF;
  IF r.vehicle_category::text='large' AND _change_type<>'trip_options' THEN RAISE EXCEPTION 'large_transport_stop_options_only'; END IF;
  IF jsonb_typeof(_payload->'extra_minutes') IS DISTINCT FROM 'number' OR (_payload->>'extra_minutes')::numeric NOT BETWEEN 0 AND 120 OR mod((_payload->>'extra_minutes')::numeric,5)<>0 THEN RAISE EXCEPTION 'invalid_extra_minutes'; END IF;
 END IF;
 INSERT INTO public.trip_change_proposals(request_id,requested_by,target_user,change_type,payload)
 VALUES(_request_id,auth.uid(),v_target,_change_type,_payload) RETURNING id INTO v_id;
 RETURN v_id;
END $fn$;
REVOKE ALL ON FUNCTION public.submit_trip_change_proposal(uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.submit_trip_change_proposal(uuid,text,jsonb) TO authenticated;


COMMIT;
