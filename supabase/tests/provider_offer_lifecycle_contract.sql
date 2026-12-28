-- Read-only contract assertions for the provider offer lifecycle RPC migration.
DO $test$
DECLARE
  v_accept_service text;
  v_accept_large text;
  v_reject_worker text;
BEGIN
  SELECT pg_get_functiondef('public.accept_service_request(uuid)'::regprocedure) INTO v_accept_service;
  SELECT pg_get_functiondef('public.accept_large_vehicle_request(uuid)'::regprocedure) INTO v_accept_large;
  SELECT pg_get_functiondef('public.reject_worker_service_offer(uuid)'::regprocedure) INTO v_reject_worker;

  IF position('o.status = ''pending''' in v_accept_service) = 0
     OR position('o.expires_at > now()' in v_accept_service) = 0
     OR position('service_request_providers' in v_accept_service) = 0
     OR position('request_fully_staffed' in v_accept_service) = 0
     OR position('provider_has_active_request' in v_accept_service) = 0
     OR position('cannot_accept_own_request' in v_accept_service) = 0 THEN
    RAISE EXCEPTION 'accept_service_request lifecycle contract failed';
  END IF;

  IF position('o.status = ''pending''' in v_accept_large) = 0
     OR position('o.expires_at > now()' in v_accept_large) = 0
     OR position('request_offer_expired' in v_accept_large) = 0
     OR position('status IN (''pending'',''rejected'',''expired'')' in v_accept_large) > 0 THEN
    RAISE EXCEPTION 'accept_large_vehicle_request expiry contract failed';
  END IF;

  IF position('o.expires_at <= now()' in v_reject_worker) = 0 THEN
    RAISE EXCEPTION 'reject_worker_service_offer expiry contract failed';
  END IF;

  RAISE NOTICE 'PASS: provider offer lifecycle RPC contracts';
END
$test$;
