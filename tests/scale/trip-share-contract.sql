-- PostgreSQL contract test for secure live trip sharing.
\set ON_ERROR_STOP on
DO $$ BEGIN CREATE ROLE service_role NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;

CREATE TABLE public.profiles(id uuid PRIMARY KEY);
CREATE TYPE public.request_status AS ENUM ('pending','searching','accepted','in_progress','completed','cancelled');
CREATE TABLE public.service_requests(
 id uuid PRIMARY KEY, customer_id uuid NOT NULL, provider_id uuid, provider_role text,
 status public.request_status NOT NULL, pickup_text text, dest_text text
);
CREATE TABLE public.live_locations(
 request_id uuid NOT NULL, user_id uuid NOT NULL, role text NOT NULL,
 provider_role text, lat double precision NOT NULL, lng double precision NOT NULL,
 heading double precision, updated_at timestamptz NOT NULL DEFAULT now()
);

\ir ../../supabase/migrations/20261225130000_secure_live_trip_sharing.sql
\ir ../../supabase/migrations/20261225130000_secure_live_trip_sharing.sql

INSERT INTO public.profiles(id) VALUES
 ('00000000-0000-0000-0000-000000000001'),
 ('00000000-0000-0000-0000-000000000002'),
 ('00000000-0000-0000-0000-000000000003');
INSERT INTO public.service_requests(id,customer_id,provider_id,provider_role,status,pickup_text,dest_text)
VALUES ('10000000-0000-0000-0000-000000000001',
 '00000000-0000-0000-0000-000000000001',
 '00000000-0000-0000-0000-000000000002',
 'driver','accepted','النجف - حي الأنصار 07801234567','النجف - شارع الروان');
INSERT INTO public.live_locations(request_id,user_id,role,provider_role,lat,lng,heading)
VALUES ('10000000-0000-0000-0000-000000000001',
 '00000000-0000-0000-0000-000000000002','provider','driver',32.0259,44.3462,90);

-- A participant can create and read a minimal public snapshot.
DO $$
DECLARE v_expiry timestamptz; v_snapshot jsonb; v_revoked boolean;
BEGIN
 v_expiry:=public.create_trip_share_link(
  '10000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000001',
  repeat('a',64),now()+interval '6 hours');
 IF v_expiry<=now() THEN RAISE EXCEPTION 'share expiry not stored'; END IF;
 v_snapshot:=public.read_trip_share_snapshot(repeat('a',64));
 IF v_snapshot->>'status'<>'accepted'
    OR v_snapshot->'provider_location'->>'latitude'<>'32.0259'
    OR v_snapshot ? 'phone'
    OR v_snapshot ? 'customer_id'
    OR v_snapshot ? 'provider_id'
    OR v_snapshot->>'pickup_label' ~ '[0-9]{8}' THEN
   RAISE EXCEPTION 'public snapshot contains wrong or excessive data: %',v_snapshot;
 END IF;
 v_revoked:=public.revoke_trip_share_link(
  '10000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000002');
 IF NOT v_revoked THEN RAISE EXCEPTION 'explicit revoke did not revoke link'; END IF;
 BEGIN
  PERFORM public.read_trip_share_snapshot(repeat('a',64));
  RAISE EXCEPTION 'revoked link was still readable';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM='revoked link was still readable' THEN RAISE; END IF;
  IF SQLERRM<>'share_link_unavailable' THEN RAISE; END IF;
 END;

 PERFORM public.create_trip_share_link(
  '10000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000001',
  repeat('b',64),now()+interval '6 hours');
 UPDATE public.service_requests SET status='completed'
 WHERE id='10000000-0000-0000-0000-000000000001';
 BEGIN
  PERFORM public.read_trip_share_snapshot(repeat('b',64));
  RAISE EXCEPTION 'terminal trip link was still readable';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM='terminal trip link was still readable' THEN RAISE; END IF;
  IF SQLERRM<>'share_link_unavailable' THEN RAISE; END IF;
 END;
END $$;

-- Non-participants cannot create or revoke links, including when provider_id is nullable.
INSERT INTO public.service_requests(id,customer_id,provider_id,provider_role,status,pickup_text,dest_text)
VALUES ('10000000-0000-0000-0000-000000000002',
 '00000000-0000-0000-0000-000000000001',
 '00000000-0000-0000-0000-000000000002',
 'driver','in_progress','نقطة انطلاق','الوجهة');
DO $$
BEGIN
 BEGIN
  PERFORM public.create_trip_share_link(
   '10000000-0000-0000-0000-000000000002',
   '00000000-0000-0000-0000-000000000003',
   repeat('c',64),now()+interval '6 hours');
  RAISE EXCEPTION 'non-participant created a share link';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM='non-participant created a share link' THEN RAISE; END IF;
  IF SQLERRM<>'trip_share_not_allowed' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.revoke_trip_share_link(
   '10000000-0000-0000-0000-000000000002',
   '00000000-0000-0000-0000-000000000003');
  RAISE EXCEPTION 'non-participant revoked a share link';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM='non-participant revoked a share link' THEN RAISE; END IF;
  IF SQLERRM<>'trip_share_not_allowed' THEN RAISE; END IF;
 END;
END $$;

-- Enforce the atomic per-link rate limit: 60 reads per minute, then HTTP 429.
DO $$
DECLARE i integer; v_message text;
BEGIN
 PERFORM public.create_trip_share_link(
  '10000000-0000-0000-0000-000000000002',
  '00000000-0000-0000-0000-000000000001',
  repeat('d',64),now()+interval '6 hours');
 FOR i IN 1..61 LOOP
  BEGIN
   PERFORM public.read_trip_share_snapshot(repeat('d',64));
   IF i=61 THEN RAISE EXCEPTION 'rate limit did not stop request 61'; END IF;
  EXCEPTION WHEN OTHERS THEN
   GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
   IF v_message='rate limit did not stop request 61' THEN RAISE; END IF;
   IF v_message<>'share_rate_limited' OR i<>61 THEN RAISE; END IF;
  END;
 END LOOP;
END $$;

-- Expired links are rejected even if they were never explicitly revoked.
DO $$
BEGIN
 PERFORM public.create_trip_share_link(
  '10000000-0000-0000-0000-000000000002',
  '00000000-0000-0000-0000-000000000001',
  repeat('e',64),now()+interval '100 milliseconds');
END $$;
SELECT pg_sleep(0.2);
DO $$
BEGIN
 BEGIN
  PERFORM public.read_trip_share_snapshot(repeat('e',64));
  RAISE EXCEPTION 'expired link was still readable';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM='expired link was still readable' THEN RAISE; END IF;
  IF SQLERRM<>'share_link_unavailable' THEN RAISE; END IF;
 END;
END $$;

\echo 'PASS secure live trip sharing PostgreSQL contract'
