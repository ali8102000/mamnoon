CREATE OR REPLACE FUNCTION public.get_provider_cancellation_penalty_preview(_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  r public.service_requests%rowtype;
  s public.provider_cancellation_penalty_settings%rowtype;
  v_elapsed numeric;
  v_rate numeric;
  v_base numeric;
  v_amount bigint;
  v_balance bigint;
  v_accepted_at timestamptz;
  v_provider uuid := auth.uid();
BEGIN
  IF v_provider IS NULL THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO r FROM public.service_requests WHERE id = _request_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found'; END IF;
  IF r.provider_id IS DISTINCT FROM v_provider
     AND NOT (r.type::text = 'service' AND public.is_service_request_provider(_request_id, v_provider)) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO s FROM public.provider_cancellation_penalty_settings WHERE id = true;
  IF NOT FOUND THEN
    s.enabled := false; s.grace_minutes := 5; s.penalty_percent := 10;
  END IF;
  SELECT accepted_at INTO v_accepted_at
  FROM public.service_request_providers
  WHERE request_id = _request_id AND provider_id = v_provider;
  -- service_requests has no provider_cancellation_accepted_at column.
  v_accepted_at := COALESCE(v_accepted_at, r.accepted_at, r.created_at);
  v_elapsed := GREATEST(0, EXTRACT(EPOCH FROM (now() - v_accepted_at)) / 60.0);
  v_rate := CASE
    WHEN NOT COALESCE(s.enabled, false) THEN 0
    WHEN v_elapsed <= s.grace_minutes THEN s.penalty_percent / 2
    ELSE s.penalty_percent
  END;
  v_base := GREATEST(0, COALESCE(r.customer_payable, r.customer_price, r.price_estimate, 0));
  v_amount := ROUND(v_base * v_rate / 100.0)::bigint;
  SELECT balance_iqd INTO v_balance FROM public.account_wallets WHERE user_id = v_provider;
  RETURN jsonb_build_object(
    'enabled', COALESCE(s.enabled, false),
    'elapsed_minutes', ROUND(v_elapsed, 2),
    'grace_minutes', COALESCE(s.grace_minutes, 5),
    'penalty_percent', COALESCE(s.penalty_percent, 10),
    'applied_percent', v_rate,
    'base_amount_iqd', ROUND(v_base)::bigint,
    'penalty_amount_iqd', v_amount,
    'wallet_balance_iqd', COALESCE(v_balance, 0),
    'stage', CASE WHEN v_rate = 0 THEN 'disabled'
      WHEN v_elapsed <= COALESCE(s.grace_minutes,5) THEN 'half' ELSE 'full' END
  );
END;
$function$;
