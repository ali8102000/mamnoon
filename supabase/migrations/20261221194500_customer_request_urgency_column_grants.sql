-- Allow customers to toggle only the three request urgency flags.
-- Keep table-wide UPDATE revoked; existing RLS policies still restrict rows
-- to the authenticated customer who owns the request.
GRANT UPDATE (
  taxi_urgency_enabled,
  service_urgency_enabled,
  large_vehicle_urgency_enabled
) ON TABLE public.service_requests TO authenticated;

DO $$
BEGIN
  IF NOT has_column_privilege('authenticated', 'public.service_requests', 'taxi_urgency_enabled', 'UPDATE')
     OR NOT has_column_privilege('authenticated', 'public.service_requests', 'service_urgency_enabled', 'UPDATE')
     OR NOT has_column_privilege('authenticated', 'public.service_requests', 'large_vehicle_urgency_enabled', 'UPDATE') THEN
    RAISE EXCEPTION 'customer_request_urgency_column_grants_missing';
  END IF;

  IF has_column_privilege('authenticated', 'public.service_requests', 'status', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.service_requests', 'customer_price', 'UPDATE') THEN
    RAISE EXCEPTION 'unexpected_service_requests_update_privilege_expansion';
  END IF;
END
$$;
