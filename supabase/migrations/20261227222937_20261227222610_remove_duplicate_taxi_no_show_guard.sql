-- The production service_requests table already had the canonical guard trigger.
-- Remove only the duplicate trigger introduced by the no-show attachment migration.
DROP TRIGGER IF EXISTS trg_guard_no_cancel_after_taxi_acceptance ON public.service_requests;
DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.service_requests'::regclass
      AND tgname = 'guard_no_cancel_after_taxi_acceptance'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'canonical_taxi_no_show_guard_missing';
  END IF;
END
$verify$;
