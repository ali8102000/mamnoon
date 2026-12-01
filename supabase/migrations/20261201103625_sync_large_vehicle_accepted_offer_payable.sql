-- Keep the final accepted large-vehicle offer as the authoritative payable
-- amount so the provider commission trigger cannot deduct against an earlier
-- customer budget or stale payable value.
DO $migration$
DECLARE
  v_def text;
  v_updated text;
  v_anchor text := 'customer_price = o.proposed_price,';
BEGIN
  SELECT pg_get_functiondef('public.accept_large_vehicle_offer(uuid)'::regprocedure)
    INTO v_def;
  IF position(v_anchor in v_def) = 0 THEN
    RAISE EXCEPTION 'accept_large_vehicle_offer accepted price anchor missing';
  END IF;
  IF position('customer_payable = o.proposed_price' in v_def) > 0 THEN
    RAISE EXCEPTION 'accept_large_vehicle_offer already synchronizes customer_payable';
  END IF;
  v_updated := replace(v_def, v_anchor,
    v_anchor || chr(10) || '                    customer_payable = o.proposed_price,');
  IF v_updated = v_def THEN
    RAISE EXCEPTION 'accept_large_vehicle_offer update made no change';
  END IF;
  EXECUTE v_updated;
END
$migration$;
