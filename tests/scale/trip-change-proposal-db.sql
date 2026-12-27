\set ON_ERROR_STOP on
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE 'CREATE ROLE anon'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE 'CREATE ROLE authenticated'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN EXECUTE 'CREATE ROLE service_role'; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.role',true),'')
$$;
CREATE TABLE IF NOT EXISTS public.profiles(id uuid PRIMARY KEY);
CREATE TABLE IF NOT EXISTS public.service_requests(
 id uuid PRIMARY KEY,
 customer_id uuid NOT NULL REFERENCES public.profiles(id),
 provider_id uuid REFERENCES public.profiles(id),
 provider_role text,
 type text NOT NULL,
 status text NOT NULL,
 vehicle_category text,
 pickup_lat numeric,
 pickup_lng numeric,
 dest_text text,
 dest_lat numeric,
 dest_lng numeric,
 trip_type text NOT NULL DEFAULT 'one_way',
 extra_minutes integer NOT NULL DEFAULT 0,
 distance_km numeric,
 duration_min numeric,
 work_hours numeric,
 price_estimate numeric,
 customer_price numeric,
 customer_payable numeric,
 payment_method text DEFAULT 'cash',
 coupon_code text,
 coupon_id uuid,
 coupon_discount numeric DEFAULT 0,
 fare_breakdown jsonb,
 is_intercity boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION public.prevent_request_coupon_tampering()
RETURNS trigger LANGUAGE plpgsql AS $coupon_guard$
BEGIN
 IF NEW.coupon_code IS DISTINCT FROM OLD.coupon_code
    OR NEW.coupon_id IS DISTINCT FROM OLD.coupon_id
    OR NEW.coupon_discount IS DISTINCT FROM OLD.coupon_discount
    OR NEW.customer_payable IS DISTINCT FROM OLD.customer_payable THEN
  RAISE EXCEPTION 'coupon fields immutable';
 END IF;
 RETURN NEW;
END;
$coupon_guard$;
CREATE TRIGGER z_prevent_request_coupon_tampering
BEFORE UPDATE ON public.service_requests
FOR EACH ROW EXECUTE FUNCTION public.prevent_request_coupon_tampering();
\ir ../../supabase/migrations/20261222180901_secure_trip_change_proposals.sql
\ir ../../supabase/migrations/20261222180901_secure_trip_change_proposals.sql
\ir ../../supabase/migrations/20261227222411_20261222182300_allow_large_transport_stops.sql
\ir ../../supabase/migrations/20261227222411_20261222182300_allow_large_transport_stops.sql
DO $trip_change_test$
DECLARE
 c uuid:='10000000-0000-4000-8000-000000000001';
 p uuid:='10000000-0000-4000-8000-000000000002';
 req uuid:='20000000-0000-4000-8000-000000000001';
 proposal uuid;
 rejected_proposal uuid;
 expired_proposal uuid;
 stale_proposal uuid;
 usta_proposal uuid;
 usta_req uuid:='20000000-0000-4000-8000-000000000002';
 non_usta_req uuid:='20000000-0000-4000-8000-000000000005';
 non_usta_proposal uuid;
 coupon_req uuid:='20000000-0000-4000-8000-000000000003';
 electronic_req uuid:='20000000-0000-4000-8000-000000000004';
 coupon_proposal uuid;
 electronic_proposal uuid;
 large_req uuid:='20000000-0000-4000-8000-000000000006';
 large_proposal uuid;
 p2 uuid:='10000000-0000-4000-8000-000000000003';
BEGIN
 INSERT INTO public.profiles(id) VALUES(c),(p),(p2) ON CONFLICT DO NOTHING;
 INSERT INTO public.service_requests(id,customer_id,provider_id,type,status,vehicle_category,dest_text,dest_lat,dest_lng)
 VALUES(req,c,p,'taxi','accepted','economy','Old destination',32.0,44.0)
 ON CONFLICT(id) DO NOTHING;

 PERFORM set_config('request.jwt.claim.sub',c::text,true);
 PERFORM set_config('request.jwt.claim.role','authenticated',true);
 proposal:=public.submit_trip_change_proposal(req,'destination',
   '{"dest_text":"New destination","dest_lat":32.1,"dest_lng":44.1}'::jsonb);
 IF NOT EXISTS(SELECT 1 FROM public.trip_change_proposals WHERE id=proposal AND target_user=p AND status='pending') THEN
   RAISE EXCEPTION 'proposal recipient/status contract failed';
 END IF;
 BEGIN
   PERFORM public.respond_trip_change_proposal(proposal,'approved',NULL);
   RAISE EXCEPTION 'requester must not approve own proposal';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM NOT LIKE '%counterparty_approval_required%' THEN RAISE; END IF;
 END;

 PERFORM set_config('request.jwt.claim.sub',p::text,true);
 PERFORM public.respond_trip_change_proposal(proposal,'approved',NULL);
 BEGIN
   PERFORM public.finalize_trip_change_proposal(proposal,5,8,2500,'{"source":"test"}'::jsonb,false);
   RAISE EXCEPTION 'authenticated role must not finalize';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM NOT LIKE '%service_role_required%' THEN RAISE; END IF;
 END;

 PERFORM set_config('request.jwt.claim.role','service_role',true);
 PERFORM public.finalize_trip_change_proposal(proposal,5,8,2500,'{"source":"trusted-test-route"}'::jsonb,false);
 IF NOT EXISTS(SELECT 1 FROM public.service_requests WHERE id=req AND dest_text='New destination' AND dest_lat=32.1 AND price_estimate=2500 AND customer_payable=2500 AND distance_km=5) THEN
   RAISE EXCEPTION 'approved destination/fare was not applied';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.trip_change_proposals WHERE id=proposal AND status='applied') THEN
   RAISE EXCEPTION 'proposal was not marked applied';
 END IF;

 PERFORM set_config('request.jwt.claim.sub',c::text,true);
 PERFORM set_config('request.jwt.claim.role','authenticated',true);
 BEGIN
   PERFORM public.submit_trip_change_proposal(req,'destination',
     '{"dest_text":"Invalid","dest_lat":91,"dest_lng":44}'::jsonb);
   RAISE EXCEPTION 'invalid coordinates must be rejected';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM NOT LIKE '%destination_coordinates_out_of_range%' THEN RAISE; END IF;
 END;

 proposal:=public.submit_trip_change_proposal(req,'second_destination',
   '{"extra_stops":[{"label":"Second stop","lat":32.2,"lng":44.2}]}'::jsonb);
 BEGIN
   PERFORM public.submit_trip_change_proposal(req,'trip_options','{"extra_minutes":10}'::jsonb);
   RAISE EXCEPTION 'parallel pending proposals must be rejected';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 PERFORM set_config('request.jwt.claim.sub',p::text,true);
 PERFORM public.respond_trip_change_proposal(proposal,'rejected','Not agreed');
 IF NOT EXISTS(SELECT 1 FROM public.trip_change_proposals WHERE id=proposal AND status='rejected') THEN
   RAISE EXCEPTION 'rejection was not recorded';
 END IF;

 -- An expired pending proposal must not block the next valid proposal.
 PERFORM set_config('request.jwt.claim.sub',c::text,true);
 expired_proposal:=public.submit_trip_change_proposal(req,'destination',
   '{"dest_text":"Expired destination","dest_lat":32.3,"dest_lng":44.3}'::jsonb);
 UPDATE public.trip_change_proposals SET expires_at=now()-interval '1 minute' WHERE id=expired_proposal;
 proposal:=public.submit_trip_change_proposal(req,'trip_options','{"extra_minutes":15}'::jsonb);
 IF NOT EXISTS(SELECT 1 FROM public.trip_change_proposals WHERE id=expired_proposal AND status='expired') THEN
   RAISE EXCEPTION 'expired pending proposal was not cleaned up';
 END IF;
 PERFORM set_config('request.jwt.claim.sub',p::text,true);
 PERFORM public.respond_trip_change_proposal(proposal,'rejected','Declined');

 -- A proposal cannot be approved after the assigned provider changes.
 PERFORM set_config('request.jwt.claim.sub',c::text,true);
 stale_proposal:=public.submit_trip_change_proposal(req,'destination',
   '{"dest_text":"Stale destination","dest_lat":32.4,"dest_lng":44.4}'::jsonb);
 UPDATE public.service_requests SET provider_id=p2 WHERE id=req;
 PERFORM set_config('request.jwt.claim.sub',p::text,true);
 BEGIN
   PERFORM public.respond_trip_change_proposal(stale_proposal,'approved',NULL);
   RAISE EXCEPTION 'stale provider proposal must be rejected';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM NOT LIKE '%trip_change_parties_or_request_changed%' THEN RAISE; END IF;
 END;

 -- Usta maintenance duration is extended only after the customer approves.
 INSERT INTO public.service_requests(id,customer_id,provider_id,provider_role,type,status,pickup_lat,pickup_lng,dest_text,dest_lat,dest_lng,work_hours,price_estimate,customer_price,customer_payable)
 VALUES(usta_req,c,p,'worker','service','accepted',32.0,44.0,'Work site',32.05,44.05,2,20000,20000,20000);
 PERFORM set_config('request.jwt.claim.sub',p::text,true);
 usta_proposal:=public.submit_trip_change_proposal(usta_req,'second_destination','{"extra_work_hours":1,"extra_stops":[{"label":"Second work site","lat":32.2,"lng":44.2}]}'::jsonb);
 PERFORM set_config('request.jwt.claim.sub',c::text,true);
 PERFORM public.respond_trip_change_proposal(usta_proposal,'approved',NULL);
 PERFORM set_config('request.jwt.claim.role','service_role',true);
 PERFORM public.finalize_trip_change_proposal(usta_proposal,NULL,NULL,NULL,NULL,NULL);
 IF NOT EXISTS(SELECT 1 FROM public.service_requests WHERE id=usta_req AND work_hours=3 AND jsonb_array_length(extra_stops)=1 AND extra_stops->0->>'label'='Second work site' AND price_estimate=20000 AND customer_price=20000 AND customer_payable=20000) THEN
   RAISE EXCEPTION 'approved Usta duration and second work site were not applied';
 END IF;

 -- A service request assigned to a non-Usta provider cannot accept work-site or duration changes.
 INSERT INTO public.service_requests(id,customer_id,provider_id,provider_role,type,status,pickup_lat,pickup_lng,work_hours)
 VALUES(non_usta_req,c,p,'large_driver','service','accepted',32.0,44.0,2);
 PERFORM set_config('request.jwt.claim.sub',p::text,true);
 PERFORM set_config('request.jwt.claim.role','authenticated',true);
 BEGIN
   non_usta_proposal:=public.submit_trip_change_proposal(non_usta_req,'second_destination',
     '{"extra_stops":[{"label":"Forbidden work site","lat":32.2,"lng":44.2}]}'::jsonb);
   RAISE EXCEPTION 'non-Usta service provider must not change work sites';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM NOT LIKE '%trip_change_requires_usta_provider%' THEN RAISE; END IF;
 END;
 non_usta_proposal:=gen_random_uuid();
 INSERT INTO public.trip_change_proposals(id,request_id,requested_by,target_user,change_type,payload,status)
 VALUES(non_usta_proposal,non_usta_req,p,c,'second_destination',
   '{"extra_stops":[{"label":"Forbidden work site","lat":32.2,"lng":44.2}]}'::jsonb,'approved');
 PERFORM set_config('request.jwt.claim.role','service_role',true);
 BEGIN
   PERFORM public.finalize_trip_change_proposal(non_usta_proposal,NULL,NULL,NULL,NULL,NULL);
   RAISE EXCEPTION 'service finalizer must reject non-Usta providers';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM NOT LIKE '%trip_change_requires_usta_provider%' THEN RAISE; END IF;
 END;

 -- Never mutate an accepted invoice backed by a redeemed coupon or electronic payment.
 INSERT INTO public.service_requests(id,customer_id,provider_id,type,status,vehicle_category,pickup_lat,pickup_lng,dest_text,dest_lat,dest_lng,price_estimate,payment_method,coupon_code,coupon_id,coupon_discount,customer_payable)
 VALUES(coupon_req,c,p,'taxi','accepted','economy',32.0,44.0,'Coupon destination',32.1,44.1,2500,'cash','TESTCOUPON','30000000-0000-4000-8000-000000000001',500,2000);
 PERFORM set_config('request.jwt.claim.sub',c::text,true);
 PERFORM set_config('request.jwt.claim.role','authenticated',true);
 BEGIN
   PERFORM public.submit_trip_change_proposal(coupon_req,'destination',
     '{"dest_text":"Coupon changed","dest_lat":32.2,"dest_lng":44.2}'::jsonb);
   RAISE EXCEPTION 'coupon-backed trip proposal must be rejected before approval';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM NOT LIKE '%trip_change_after_coupon_or_electronic_payment_not_supported%' THEN RAISE; END IF;
 END;
 coupon_proposal:=gen_random_uuid();
 INSERT INTO public.trip_change_proposals(id,request_id,requested_by,target_user,change_type,payload,status)
 VALUES(coupon_proposal,coupon_req,c,p,'destination',
   '{"dest_text":"Coupon changed","dest_lat":32.2,"dest_lng":44.2}'::jsonb,'approved');
 PERFORM set_config('request.jwt.claim.role','service_role',true);
 BEGIN
   PERFORM public.finalize_trip_change_proposal(coupon_proposal,6,9,3000,'{"source":"test"}'::jsonb,false);
   RAISE EXCEPTION 'coupon-backed invoice change must be blocked';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM NOT LIKE '%trip_change_with_redeemed_coupon_not_supported%' THEN RAISE; END IF;
 END;

 INSERT INTO public.service_requests(id,customer_id,provider_id,type,status,vehicle_category,pickup_lat,pickup_lng,dest_text,dest_lat,dest_lng,price_estimate,payment_method,customer_payable)
 VALUES(electronic_req,c,p,'taxi','accepted','economy',32.0,44.0,'Electronic destination',32.1,44.1,2500,'zaincash',2500);
 PERFORM set_config('request.jwt.claim.sub',c::text,true);
 PERFORM set_config('request.jwt.claim.role','authenticated',true);
 BEGIN
   PERFORM public.submit_trip_change_proposal(electronic_req,'destination',
     '{"dest_text":"Electronic changed","dest_lat":32.2,"dest_lng":44.2}'::jsonb);
   RAISE EXCEPTION 'electronic-payment trip proposal must be rejected before approval';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM NOT LIKE '%trip_change_after_coupon_or_electronic_payment_not_supported%' THEN RAISE; END IF;
 END;
 electronic_proposal:=gen_random_uuid();
 INSERT INTO public.trip_change_proposals(id,request_id,requested_by,target_user,change_type,payload,status)
 VALUES(electronic_proposal,electronic_req,c,p,'destination',
   '{"dest_text":"Electronic changed","dest_lat":32.2,"dest_lng":44.2}'::jsonb,'approved');
 PERFORM set_config('request.jwt.claim.role','service_role',true);
 BEGIN
   PERFORM public.finalize_trip_change_proposal(electronic_proposal,6,9,3000,'{"source":"test"}'::jsonb,false);
   RAISE EXCEPTION 'electronically paid invoice change must be blocked';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM NOT LIKE '%trip_change_after_electronic_payment_not_supported%' THEN RAISE; END IF;
 END;
 
 -- Large transport may add a loading/unloading wait without submitting taxi-only trip types.
 INSERT INTO public.service_requests(id,customer_id,provider_id,type,status,vehicle_category,pickup_lat,pickup_lng,dest_text,dest_lat,dest_lng,price_estimate,customer_price,customer_payable)
 VALUES(large_req,c,p,'taxi','accepted','large',32.0,44.0,'Warehouse',32.1,44.1,15000,15000,15000);
 PERFORM set_config('request.jwt.claim.sub',c::text,true);
 PERFORM set_config('request.jwt.claim.role','authenticated',true);
 large_proposal:=public.submit_trip_change_proposal(large_req,'trip_options','{"extra_minutes":10}'::jsonb);
 IF NOT EXISTS(SELECT 1 FROM public.trip_change_proposals WHERE id=large_proposal AND target_user=p AND status='pending') THEN
   RAISE EXCEPTION 'large transport stop proposal was not accepted';
 END IF;
 BEGIN
   PERFORM public.submit_trip_change_proposal(large_req,'trip_options','{"trip_type":"round_trip","extra_minutes":10}'::jsonb);
   RAISE EXCEPTION 'large transport must not accept unsupported round-trip type';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM NOT LIKE '%taxi_trip_type_not_supported%' THEN RAISE; END IF;
 END;
 PERFORM set_config('request.jwt.claim.sub',p::text,true);
 PERFORM public.respond_trip_change_proposal(large_proposal,'approved',NULL);
 PERFORM set_config('request.jwt.claim.role','service_role',true);
 PERFORM public.finalize_trip_change_proposal(large_proposal,7,12,NULL,NULL,false);
 IF NOT EXISTS(SELECT 1 FROM public.service_requests WHERE id=large_req AND extra_minutes=10 AND distance_km=7 AND duration_min=12 AND customer_payable=15000) THEN
   RAISE EXCEPTION 'approved large transport wait time was not applied without changing fare';
 END IF;

END;
$trip_change_test$;
SELECT 'trip change proposal database contract passed' AS result;
