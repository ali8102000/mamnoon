-- Read-only contract test for least-privilege service request creation.
DO $test$
BEGIN
  IF has_table_privilege('authenticated', 'public.service_requests', 'INSERT') THEN
    RAISE EXCEPTION 'authenticated must not retain table-level INSERT on service_requests';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.service_requests', 'SELECT') THEN
    RAISE EXCEPTION 'authenticated must retain SELECT for insert(...).select(id)';
  END IF;
  IF NOT has_column_privilege('authenticated', 'public.service_requests', 'customer_id', 'INSERT')
     OR NOT has_column_privilege('authenticated', 'public.service_requests', 'customer_price', 'INSERT')
     OR NOT has_column_privilege('authenticated', 'public.service_requests', 'service_id', 'INSERT') THEN
    RAISE EXCEPTION 'required customer-controlled insert columns are missing';
  END IF;
  IF has_column_privilege('authenticated', 'public.service_requests', 'status', 'INSERT')
     OR has_column_privilege('authenticated', 'public.service_requests', 'provider_id', 'INSERT')
     OR has_column_privilege('authenticated', 'public.service_requests', 'provider_role', 'INSERT')
     OR has_column_privilege('authenticated', 'public.service_requests', 'commission', 'INSERT')
     OR has_column_privilege('authenticated', 'public.service_requests', 'price_estimate', 'INSERT')
     OR has_column_privilege('authenticated', 'public.service_requests', 'cash_settled_at', 'INSERT')
     OR has_column_privilege('authenticated', 'public.service_requests', 'cash_received_iqd', 'INSERT') THEN
    RAISE EXCEPTION 'server-owned request fields must not be client-insertable';
  END IF;
  RAISE NOTICE 'PASS: service_requests insert privileges are least-privilege';
END
$test$;
