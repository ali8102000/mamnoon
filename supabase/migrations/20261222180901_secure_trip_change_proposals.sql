-- Two-party approval workflow for post-acceptance trip changes.
-- Final route/fare values must be calculated by a trusted service-role Edge Function.
BEGIN;
ALTER TABLE public.service_requests
  ADD COLUMN IF NOT EXISTS extra_stops jsonb NOT NULL DEFAULT '[]'::jsonb;
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.service_requests'::regclass AND conname='service_requests_extra_stops_array_check') THEN
  ALTER TABLE public.service_requests ADD CONSTRAINT service_requests_extra_stops_array_check
   CHECK (jsonb_typeof(extra_stops)='array' AND jsonb_array_length(extra_stops)<=3);
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS public.trip_change_proposals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL REFERENCES public.service_requests(id) ON DELETE CASCADE,
 requested_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 target_user uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 change_type text NOT NULL CHECK(change_type IN ('destination','second_destination','trip_options')),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','applied','expired')),
 response_reason text,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT (now()+interval '15 minutes'),
 responded_at timestamptz,
 applied_at timestamptz,
 applied_distance_km numeric,
 applied_duration_min numeric,
 applied_price_estimate numeric,
 CHECK(requested_by<>target_user)
);
CREATE INDEX IF NOT EXISTS idx_trip_change_proposals_request_created ON public.trip_change_proposals(request_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trip_change_proposals_target_status ON public.trip_change_proposals(target_user,status,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_change_proposals_one_pending ON public.trip_change_proposals(request_id) WHERE status='pending';
ALTER TABLE public.trip_change_proposals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trip_change_proposals FROM anon,authenticated;
GRANT SELECT ON public.trip_change_proposals TO authenticated;
GRANT ALL ON public.trip_change_proposals TO service_role;
DROP POLICY IF EXISTS "Trip parties read proposals" ON public.trip_change_proposals;
DO $publication$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime')
    AND NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='trip_change_proposals') THEN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.trip_change_proposals;
 END IF;
END
$publication$;
CREATE POLICY "Trip parties read proposals" ON public.trip_change_proposals FOR SELECT TO authenticated
 USING(requested_by=auth.uid() OR target_user=auth.uid()
 OR EXISTS(SELECT 1 FROM public.service_requests sr WHERE sr.id=trip_change_proposals.request_id AND (sr.customer_id=auth.uid() OR sr.provider_id=auth.uid())));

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
 IF _payload ? 'trip_type' OR _payload ? 'extra_minutes' THEN
  IF r.type::text<>'taxi' OR r.vehicle_category::text='large' THEN RAISE EXCEPTION 'taxi_trip_options_only'; END IF;
  IF _payload ? 'trip_type' AND _payload->>'trip_type' NOT IN ('one_way','round_trip','second_trip','stop') THEN RAISE EXCEPTION 'invalid_trip_type'; END IF;
  IF _payload ? 'extra_minutes' AND (jsonb_typeof(_payload->'extra_minutes') IS DISTINCT FROM 'number' OR (_payload->>'extra_minutes')::numeric NOT BETWEEN 0 AND 120 OR mod((_payload->>'extra_minutes')::numeric,5)<>0) THEN RAISE EXCEPTION 'invalid_extra_minutes'; END IF;
 END IF;
 INSERT INTO public.trip_change_proposals(request_id,requested_by,target_user,change_type,payload)
 VALUES(_request_id,auth.uid(),v_target,_change_type,_payload) RETURNING id INTO v_id;
 RETURN v_id;
END $fn$;
REVOKE ALL ON FUNCTION public.submit_trip_change_proposal(uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.submit_trip_change_proposal(uuid,text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.respond_trip_change_proposal(_proposal_id uuid,_decision text,_reason text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE p public.trip_change_proposals%ROWTYPE; r public.service_requests%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
 IF _decision NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'invalid_trip_change_decision'; END IF;
 IF _decision='rejected' AND length(trim(COALESCE(_reason,'')))=0 THEN RAISE EXCEPTION 'rejection_reason_required'; END IF;
 SELECT * INTO p FROM public.trip_change_proposals WHERE id=_proposal_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'trip_change_proposal_unavailable'; END IF;
 SELECT * INTO r FROM public.service_requests WHERE id=p.request_id FOR UPDATE;
 IF NOT FOUND OR r.status::text NOT IN ('accepted','in_progress') OR r.provider_id IS NULL
    OR NOT ((p.requested_by=r.customer_id AND p.target_user=r.provider_id) OR (p.requested_by=r.provider_id AND p.target_user=r.customer_id)) THEN
  RAISE EXCEPTION 'trip_change_parties_or_request_changed';
 END IF;
 SELECT * INTO p FROM public.trip_change_proposals WHERE id=_proposal_id FOR UPDATE;
 IF p.status<>'pending' OR p.expires_at<=now() THEN RAISE EXCEPTION 'trip_change_proposal_unavailable'; END IF;
 IF p.target_user<>auth.uid() THEN RAISE EXCEPTION 'counterparty_approval_required'; END IF;
 UPDATE public.trip_change_proposals SET status=_decision,response_reason=CASE WHEN _decision='rejected' THEN left(trim(_reason),500) ELSE NULL END,responded_at=now() WHERE id=_proposal_id;
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.respond_trip_change_proposal(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.respond_trip_change_proposal(uuid,text,text) TO authenticated;

-- Permit only the trusted trip-change finalizer to refresh the payable amount.
-- Coupon identity and redeemed discount remain immutable.
CREATE OR REPLACE FUNCTION public.prevent_request_coupon_tampering()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
 IF current_setting('mamnoon.allow_trip_change_invoice_update',true)='true'
    AND auth.role() IS NOT DISTINCT FROM 'service_role' THEN
  IF NEW.coupon_code IS DISTINCT FROM OLD.coupon_code
     OR NEW.coupon_id IS DISTINCT FROM OLD.coupon_id
     OR NEW.coupon_discount IS DISTINCT FROM OLD.coupon_discount THEN
   RAISE EXCEPTION 'coupon_redemption_fields_are_immutable';
  END IF;
  IF NEW.price_estimate IS DISTINCT FROM OLD.price_estimate
     AND (NEW.coupon_id IS NOT NULL OR COALESCE(NEW.coupon_discount,0)<>0
       OR NEW.customer_payable IS DISTINCT FROM NEW.price_estimate) THEN
   RAISE EXCEPTION 'trip_change_invoice_payable_mismatch';
  END IF;
  RETURN NEW;
 END IF;
 IF NEW.coupon_code IS DISTINCT FROM OLD.coupon_code
    OR NEW.coupon_id IS DISTINCT FROM OLD.coupon_id
    OR NEW.coupon_discount IS DISTINCT FROM OLD.coupon_discount
    OR NEW.customer_payable IS DISTINCT FROM OLD.customer_payable THEN
  RAISE EXCEPTION 'لا يمكن تعديل الكوبون أو الخصم بعد إرسال الطلب';
 END IF;
 RETURN NEW;
END
$fn$;
REVOKE ALL ON FUNCTION public.prevent_request_coupon_tampering() FROM PUBLIC,anon,authenticated;

-- Service-role only: invoke after re-routing and canonical fare calculation.
CREATE OR REPLACE FUNCTION public.finalize_trip_change_proposal(
 _proposal_id uuid,_distance_km numeric DEFAULT NULL,_duration_min numeric DEFAULT NULL,
 _price_estimate numeric DEFAULT NULL,_fare_breakdown jsonb DEFAULT NULL,_is_intercity boolean DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE p public.trip_change_proposals%ROWTYPE; r public.service_requests%ROWTYPE; data jsonb;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'service_role_required'; END IF;
 SELECT * INTO p FROM public.trip_change_proposals WHERE id=_proposal_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'approved_trip_change_required'; END IF;
 SELECT * INTO r FROM public.service_requests WHERE id=p.request_id FOR UPDATE;
 IF NOT FOUND OR r.status::text NOT IN ('accepted','in_progress') OR r.provider_id IS NULL THEN RAISE EXCEPTION 'active_accepted_trip_required'; END IF;
 SELECT * INTO p FROM public.trip_change_proposals WHERE id=_proposal_id FOR UPDATE;
 IF p.status<>'approved' OR p.expires_at<=now() THEN RAISE EXCEPTION 'approved_trip_change_required'; END IF;
 IF NOT ((p.requested_by=r.customer_id AND p.target_user=r.provider_id) OR (p.requested_by=r.provider_id AND p.target_user=r.customer_id)) THEN RAISE EXCEPTION 'trip_change_parties_or_request_changed'; END IF;
 IF r.type::text='service' AND r.provider_role::text IS DISTINCT FROM 'worker' THEN
  RAISE EXCEPTION 'trip_change_requires_usta_provider';
 END IF;
 IF r.type::text='taxi' AND r.vehicle_category::text<>'large' THEN
  IF r.coupon_id IS NOT NULL THEN RAISE EXCEPTION 'trip_change_with_redeemed_coupon_not_supported'; END IF;
  IF COALESCE(r.payment_method,'cash')<>'cash' THEN RAISE EXCEPTION 'trip_change_after_electronic_payment_not_supported'; END IF;
  IF _distance_km IS NULL OR _distance_km<=0 OR _duration_min IS NULL OR _duration_min<=0 OR _price_estimate IS NULL OR _price_estimate<1000 OR _fare_breakdown IS NULL OR jsonb_typeof(_fare_breakdown)<>'object' THEN RAISE EXCEPTION 'trusted_route_and_fare_required'; END IF;
 END IF;
 IF _distance_km IS NOT NULL AND _distance_km<=0 OR _duration_min IS NOT NULL AND _duration_min<=0 THEN RAISE EXCEPTION 'invalid_route_measurements'; END IF;
 data:=p.payload;
 PERFORM set_config('mamnoon.allow_trip_change_invoice_update','true',true);
 UPDATE public.service_requests sr SET
  dest_text=CASE WHEN data ? 'dest_text' THEN data->>'dest_text' ELSE sr.dest_text END,
  dest_lat=CASE WHEN data ? 'dest_lat' THEN (data->>'dest_lat')::numeric ELSE sr.dest_lat END,
  dest_lng=CASE WHEN data ? 'dest_lng' THEN (data->>'dest_lng')::numeric ELSE sr.dest_lng END,
  extra_stops=CASE WHEN data ? 'extra_stops' THEN data->'extra_stops' ELSE sr.extra_stops END,
  trip_type=CASE WHEN data ? 'trip_type' THEN data->>'trip_type' ELSE sr.trip_type END,
  extra_minutes=CASE WHEN data ? 'extra_minutes' THEN (data->>'extra_minutes')::integer ELSE sr.extra_minutes END,
  work_hours=CASE WHEN data ? 'extra_work_hours' THEN COALESCE(sr.work_hours,0)+(data->>'extra_work_hours')::numeric ELSE sr.work_hours END,
  distance_km=COALESCE(_distance_km,sr.distance_km),duration_min=COALESCE(_duration_min,sr.duration_min),
  price_estimate=CASE WHEN sr.type::text='taxi' AND sr.vehicle_category::text<>'large' THEN _price_estimate ELSE sr.price_estimate END,
  customer_payable=CASE WHEN sr.type::text='taxi' AND sr.vehicle_category::text<>'large' THEN _price_estimate ELSE sr.customer_payable END,
  fare_breakdown=COALESCE(_fare_breakdown,sr.fare_breakdown),is_intercity=COALESCE(_is_intercity,sr.is_intercity),updated_at=now()
 WHERE sr.id=r.id;
 PERFORM set_config('mamnoon.allow_trip_change_invoice_update','false',true);
 UPDATE public.trip_change_proposals SET status='applied',applied_at=now(),applied_distance_km=_distance_km,applied_duration_min=_duration_min,applied_price_estimate=_price_estimate WHERE id=_proposal_id;
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.finalize_trip_change_proposal(uuid,numeric,numeric,numeric,jsonb,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_trip_change_proposal(uuid,numeric,numeric,numeric,jsonb,boolean) TO service_role;
COMMIT;
