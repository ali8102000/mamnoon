CREATE TABLE public.service_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id uuid NOT NULL
);

\i supabase/migrations/20261223223916_taxi_request_idempotency_20261224010000.sql
\i supabase/migrations/20261223223916_taxi_request_idempotency_20261224010000.sql

DO $test$
DECLARE
  customer_one uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  customer_two uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  request_key uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  other_key uuid := 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  request_hash text := repeat('a', 64);
BEGIN
  INSERT INTO public.service_requests (customer_id, client_request_key, client_request_hash)
  VALUES (customer_one, request_key, request_hash);

  BEGIN
    INSERT INTO public.service_requests (customer_id, client_request_key, client_request_hash)
    VALUES (customer_one, request_key, request_hash);
    RAISE EXCEPTION 'duplicate key for the same customer unexpectedly succeeded';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  INSERT INTO public.service_requests (customer_id, client_request_key, client_request_hash)
  VALUES (customer_two, request_key, request_hash);

  BEGIN
    INSERT INTO public.service_requests (customer_id, client_request_key, client_request_hash)
    VALUES (customer_one, other_key, 'invalid-hash');
    RAISE EXCEPTION 'invalid request hash unexpectedly succeeded';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  INSERT INTO public.service_requests (customer_id)
  VALUES (customer_one);
END
$test$;
