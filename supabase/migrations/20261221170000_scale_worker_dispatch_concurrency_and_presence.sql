-- Reduce technician dispatch contention without weakening provider-role or specialty checks.
-- This migration is intentionally additive and does not alter request/customer behavior.

DO $migration$
DECLARE
  v_def text;
  v_old text;
  v_new text;
BEGIN
  -- Customer-side offer acceptance must share the same provider+role lock as
  -- the provider-side accept_service_request RPC. The worker_profiles row lock
  -- remains as a second serialization guard.
  SELECT pg_get_functiondef('public.accept_worker_service_offer(uuid)'::regprocedure)
    INTO v_def;
  v_old := $old$  PERFORM pg_advisory_xact_lock(91840060);$old$;
  v_new := $new$  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(o.provider_id::text || ':worker', 0)
  );$new$;
  IF position(v_old IN v_def) = 0 THEN
    RAISE EXCEPTION 'accept_worker_service_offer lock anchor missing; refusing unsafe replacement';
  END IF;
  v_def := replace(v_def, v_old, v_new);
  EXECUTE v_def;

  -- Customer-side worker-offer acceptance must apply the same role scope to
  -- team assignments; other provider roles must not create false conflicts.
  SELECT pg_get_functiondef('public.accept_worker_service_offer(uuid)'::regprocedure)
    INTO v_def;
  v_old := $old$WHERE srp.provider_id = o.provider_id
      AND sr.status IN ('pending','searching','accepted','in_progress')$old$;
  v_new := $new$WHERE srp.provider_id = o.provider_id
      AND sr.provider_role = 'worker'
      AND sr.status IN ('pending','searching','accepted','in_progress')$new$;
  IF position(v_old IN v_def) = 0 THEN
    RAISE EXCEPTION 'accept_worker_service_offer team-role anchor missing; refusing unsafe replacement';
  END IF;
  v_def := replace(v_def, v_old, v_new);
  EXECUTE v_def;

  -- Team participation is role-scoped: an assignment in another provider role
  -- must not block a worker from accepting technician work.
  SELECT pg_get_functiondef('public.accept_service_request(uuid)'::regprocedure)
    INTO v_def;
  v_old := $old$WHERE srp.provider_id=auth.uid() AND ar.status IN ('pending','searching','accepted','in_progress')$old$;
  v_new := $new$WHERE srp.provider_id=auth.uid() AND ar.provider_role='worker'
      AND ar.status IN ('pending','searching','accepted','in_progress')$new$;
  IF position(v_old IN v_def) = 0 THEN
    RAISE EXCEPTION 'accept_service_request worker-team role anchor missing; refusing unsafe replacement';
  END IF;
  v_def := replace(v_def, v_old, v_new);
  EXECUTE v_def;

  -- Ignore stale/inaccurate worker GPS fixes when building the eligible pool.
  SELECT pg_get_functiondef('public.advance_service_dispatch(uuid)'::regprocedure)
    INTO v_def;
  v_old := $old$WHERE pp.role='worker' AND pp.status='online' AND pp.updated_at > now() - interval '5 minutes'$old$;
  v_new := $new$WHERE pp.role='worker' AND pp.status='online'
      AND pp.updated_at > now() - interval '5 minutes'
      AND pp.accuracy_m IS NOT NULL AND pp.accuracy_m <= 100$new$;
  IF position(v_old IN v_def) = 0 THEN
    RAISE EXCEPTION 'advance_service_dispatch presence anchor missing; refusing unsafe replacement';
  END IF;
  v_def := replace(v_def, v_old, v_new);
  EXECUTE v_def;
END
$migration$;

-- Two independent queue workers can now process disjoint requests. Lock order
-- remains request -> queue (inside advance_service_dispatch), avoiding inversion.
-- SKIP LOCKED lets concurrent workers claim other requests instead of waiting
-- behind one global queue mutex.
CREATE OR REPLACE FUNCTION public.process_service_dispatch()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_id uuid;
  v_job_id bigint;
BEGIN
  FOR v_id IN
    SELECT r.id
    FROM public.service_dispatch_queue q
    JOIN public.service_requests r ON r.id = q.request_id
    WHERE q.next_at <= now()
    ORDER BY COALESCE(r.urgency_multiplier, 1) DESC,
             r.service_urgency_enabled DESC,
             q.next_at,
             q.request_id
    LIMIT 100
    FOR UPDATE OF r SKIP LOCKED
  LOOP
    PERFORM public.advance_service_dispatch(v_id);
  END LOOP;

  -- Serialize only scheduler lifecycle changes, never request processing.
  -- This prevents a new request from being stranded while idle jobs are removed.
  PERFORM pg_catalog.pg_advisory_xact_lock(91840062);
  IF NOT EXISTS (SELECT 1 FROM public.service_dispatch_queue) THEN
    FOR v_job_id IN
      SELECT jobid
      FROM cron.job
      WHERE jobname IN ('mamnoon-service-dispatch', 'mamnoon-service-dispatch-2')
    LOOP
      PERFORM cron.unschedule(v_job_id);
    END LOOP;
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.dispatch_service_request(_request_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_count integer := 0;
  v_worker integer;
  v_job_name text;
BEGIN
  INSERT INTO public.service_dispatch_queue(request_id, stage, next_at)
  SELECT id, 0, now()
  FROM public.service_requests
  WHERE id = _request_id AND type = 'service'
  ON CONFLICT (request_id) DO NOTHING;

  v_count := public.advance_service_dispatch(_request_id);

  IF EXISTS (SELECT 1 FROM public.service_dispatch_queue) THEN
    -- The same short scheduler lock is used by the idle-worker cleanup above.
    PERFORM pg_catalog.pg_advisory_xact_lock(91840062);
    FOR v_worker IN 1..2 LOOP
      v_job_name := CASE WHEN v_worker = 1
        THEN 'mamnoon-service-dispatch'
        ELSE 'mamnoon-service-dispatch-2'
      END;
      IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = v_job_name) THEN
        PERFORM cron.schedule(
          v_job_name,
          '5 seconds',
          'SELECT public.process_service_dispatch()'
        );
      END IF;
    END LOOP;
  END IF;

  RETURN v_count;
END;
$function$;

COMMENT ON FUNCTION public.process_service_dispatch() IS
  'Processes technician dispatch in parallel-safe batches using request-row SKIP LOCKED; no global processing mutex.';
COMMENT ON FUNCTION public.dispatch_service_request(uuid) IS
  'Enqueues technician requests and ensures two independent pg_cron dispatch workers are active.';


-- Complete the shared-backend lock isolation for large-vehicle offer acceptance
-- and request-scoped retry flows. This prevents unrelated providers/requests
-- from serializing behind one global advisory lock.
DO $migration$
DECLARE
  v_def text;
  v_old text;
  v_new text;
BEGIN
  SELECT pg_get_functiondef('public.accept_large_vehicle_offer(uuid)'::regprocedure)
    INTO v_def;
  v_old := $old$PERFORM pg_advisory_xact_lock(91840060);$old$;
  v_new := $new$PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(o.provider_id::text || ':large_driver', 0)
  );$new$;
  IF position(v_old IN v_def) = 0 THEN
    RAISE EXCEPTION 'accept_large_vehicle_offer global lock anchor missing; refusing unsafe replacement';
  END IF;
  v_def := replace(v_def, v_old, v_new);
  EXECUTE v_def;

  SELECT pg_get_functiondef('public.retry_taxi_dispatch(uuid)'::regprocedure)
    INTO v_def;
  v_old := $old$PERFORM pg_advisory_xact_lock(91840061);$old$;
  v_new := $new$PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(_request_id::text || ':taxi_dispatch_retry', 0)
  );$new$;
  IF position(v_old IN v_def) = 0 THEN
    RAISE EXCEPTION 'retry_taxi_dispatch global lock anchor missing; refusing unsafe replacement';
  END IF;
  v_def := replace(v_def, v_old, v_new);
  EXECUTE v_def;

  SELECT pg_get_functiondef('public.retry_large_vehicle_dispatch(uuid)'::regprocedure)
    INTO v_def;
  v_old := $old$PERFORM pg_advisory_xact_lock(91840061);$old$;
  v_new := $new$PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(_request_id::text || ':large_vehicle_dispatch_retry', 0)
  );$new$;
  IF position(v_old IN v_def) = 0 THEN
    RAISE EXCEPTION 'retry_large_vehicle_dispatch global lock anchor missing; refusing unsafe replacement';
  END IF;
  v_def := replace(v_def, v_old, v_new);
  EXECUTE v_def;

  -- The permanent taxi queue worker may run concurrently with retry RPCs.
  -- Claim each request row once per transaction, without blocking on another
  -- worker that has already claimed a different request.
  SELECT pg_get_functiondef('public.process_taxi_dispatch()'::regprocedure)
    INTO v_def;
  v_old := $old$    LIMIT 100
  LOOP$old$;
  v_new := $new$    LIMIT 100
    FOR UPDATE OF r SKIP LOCKED
  LOOP$new$;
  IF position(v_old IN v_def) = 0 THEN
    RAISE EXCEPTION 'process_taxi_dispatch queue claim anchor missing; refusing unsafe replacement';
  END IF;
  v_def := replace(v_def, v_old, v_new);
  EXECUTE v_def;
END
$migration$;
