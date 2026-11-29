CREATE OR REPLACE FUNCTION public.charge_mamnoon_commission_on_accept(p_user_id uuid, p_request_id uuid, p_base_amount_iqd bigint DEFAULT NULL::bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_request public.service_requests%ROWTYPE;
  v_role text;
  v_governorate text;
  v_event text;
  v_revenue_type text;
  v_base bigint;
  v_rate numeric(7,4) := 0;
  v_charge_percent numeric(7,4) := 100;
  v_override numeric(7,4);
  v_override_found boolean := false;
  v_commission bigint := 0;
  v_collected bigint := 0;
  v_balance bigint := 0;
  v_next_balance bigint := 0;
  v_policy public.mamnoon_commission_policies%ROWTYPE;
  v_existing public.account_wallet_transactions%ROWTYPE;
  v_key text;
BEGIN
  IF p_user_id IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'invalid_commission_target';
  END IF;

  SELECT * INTO v_request
  FROM public.service_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'request_unavailable'; END IF;

  IF v_request.provider_id IS NOT NULL AND v_request.provider_id <> p_user_id THEN
    RAISE EXCEPTION 'commission_provider_mismatch';
  END IF;

  -- The request's assigned role is authoritative. A provider may hold
  -- multiple roles, so selecting an arbitrary role from user_roles is unsafe.
  v_role := NULLIF(btrim(v_request.provider_role), '');

  IF v_role IS NULL THEN
    v_role := CASE
      WHEN v_request.type::text = 'taxi'
        AND v_request.vehicle_category::text = 'large' THEN 'large_driver'
      WHEN v_request.type::text = 'taxi' THEN 'driver'
      WHEN v_request.type::text = 'service' THEN 'worker'
      ELSE NULL
    END;
  END IF;

  IF v_role NOT IN ('driver','large_driver','worker') THEN
    RAISE EXCEPTION 'commission_provider_role_required';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = p_user_id AND role::text = v_role
  ) THEN
    RAISE EXCEPTION 'commission_provider_role_mismatch';
  END IF;

  v_governorate := COALESCE(
    v_request.governorate_key,
    (SELECT governorate_key FROM public.profiles WHERE id = p_user_id)
  );

  v_event := CASE
    WHEN v_request.type::text = 'taxi' THEN 'taxi_acceptance'
    ELSE 'service_acceptance'
  END;

  v_revenue_type := CASE
    WHEN v_request.type::text = 'taxi' THEN 'taxi_commission'
    ELSE 'service_commission'
  END;

  v_base := COALESCE(
    p_base_amount_iqd,
    v_request.customer_payable::bigint,
    v_request.customer_price::bigint,
    v_request.price_estimate::bigint,
    (SELECT ro.proposed_price::bigint
     FROM public.request_offers ro
     WHERE ro.request_id = p_request_id AND ro.provider_id = p_user_id
     ORDER BY ro.sent_at DESC NULLS LAST
     LIMIT 1),
    0
  );

  IF v_base <= 0 THEN RETURN 0; END IF;

  SELECT * INTO v_policy
  FROM public.mamnoon_commission_policies p
  WHERE p.is_enabled = true
    AND p.collection_event IN (v_event, 'all_acceptance')
    AND (p.starts_at IS NULL OR p.starts_at <= now())
    AND (p.ends_at IS NULL OR p.ends_at > now())
    AND (
      (p.scope_type = 'governorate_role'
        AND p.scope_key = COALESCE(v_governorate,'') || ':' || v_role)
      OR (p.scope_type = 'governorate' AND p.scope_key = v_governorate)
      OR (p.scope_type = 'role' AND p.scope_key = v_role)
      OR (p.scope_type = 'global' AND p.scope_key IS NULL)
    )
  ORDER BY
    CASE p.scope_type
      WHEN 'governorate_role' THEN 1
      WHEN 'governorate' THEN 2
      WHEN 'role' THEN 3
      ELSE 4
    END,
    CASE WHEN p.collection_event = 'all_acceptance' THEN 1 ELSE 0 END
  LIMIT 1;

  IF NOT FOUND THEN RETURN 0; END IF;

  v_rate := v_policy.commission_rate_percent;
  v_charge_percent := v_policy.commission_charge_percent;

  SELECT commission_charge_percent INTO v_override
  FROM public.mamnoon_user_fee_overrides
  WHERE user_id = p_user_id
    AND revoked_at IS NULL
    AND starts_at <= now()
    AND (ends_at IS NULL OR ends_at > now())
  ORDER BY starts_at DESC, created_at DESC
  LIMIT 1;

  v_override_found := FOUND;
  IF v_override_found THEN v_charge_percent := v_override; END IF;

  IF NOT v_override_found AND EXISTS (
    SELECT 1 FROM public.mamnoon_user_trial_entitlements t
    WHERE t.user_id = p_user_id
      AND t.account_role = v_role
      AND t.starts_at <= now()
      AND t.ends_at > now()
      AND (t.governorate_key IS NULL OR t.governorate_key = v_governorate)
  ) THEN
    v_charge_percent := 0;
  END IF;

  v_commission := round(
    v_base::numeric * v_rate / 100 * v_charge_percent / 100
  )::bigint;

  IF v_commission <= 0 THEN RETURN 0; END IF;

  v_key := 'mamnoon-commission:' || p_request_id::text || ':' || p_user_id::text;

  SELECT * INTO v_existing
  FROM public.account_wallet_transactions
  WHERE idempotency_key = v_key;

  IF FOUND THEN RETURN abs(v_existing.amount_iqd); END IF;

  INSERT INTO public.account_wallets(user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT balance_iqd INTO v_balance
  FROM public.account_wallets
  WHERE user_id = p_user_id
  FOR UPDATE;

  v_collected := LEAST(v_commission, GREATEST(v_balance, 0));
  v_next_balance := v_balance - v_commission;

  IF v_next_balance < -5000 THEN
    RAISE EXCEPTION 'wallet_debt_limit_exceeded';
  END IF;

  INSERT INTO public.account_wallet_transactions(
    user_id, transaction_type, amount_iqd, balance_after_iqd,
    provider, provider_reference, idempotency_key, description, metadata
  ) VALUES (
    p_user_id, 'deduction', -v_commission, v_next_balance,
    'mamnoon', p_request_id::text, v_key,
    'عمولة ممنون على الطلب',
    jsonb_build_object(
      'request_id', p_request_id,
      'collection_event', v_event,
      'provider_role', v_role,
      'commission_rate_percent', v_rate,
      'commission_charge_percent', v_charge_percent
    )
  );

  UPDATE public.account_wallets
  SET balance_iqd = v_next_balance, updated_at = now()
  WHERE user_id = p_user_id;

  INSERT INTO public.mamnoon_revenue_ledger(
    user_id, request_id, revenue_type, assessed_iqd, collected_iqd,
    status, idempotency_key, metadata
  ) VALUES (
    p_user_id, p_request_id, v_revenue_type, v_commission, v_collected,
    CASE
      WHEN v_collected >= v_commission THEN 'collected'
      WHEN v_collected > 0 THEN 'partially_collected'
      ELSE 'accrued'
    END,
    v_key,
    jsonb_build_object(
      'base_amount_iqd', v_base,
      'provider_role', v_role,
      'commission_rate_percent', v_rate,
      'commission_charge_percent', v_charge_percent,
      'wallet_balance_after_iqd', v_next_balance
    )
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  UPDATE public.service_requests
  SET commission = v_commission
  WHERE id = p_request_id;

  RETURN v_commission;
END;
$function$


CREATE OR REPLACE FUNCTION public.charge_commission_on_provider_milestone()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NEW.provider_id IS NULL OR NEW.type::text NOT IN ('taxi','service') THEN
    RETURN NEW;
  END IF;

  IF (OLD.provider_arrived_at IS NULL AND NEW.provider_arrived_at IS NOT NULL)
     OR (OLD.status::text IS DISTINCT FROM 'in_progress' AND NEW.status::text = 'in_progress')
     OR (OLD.status::text IS DISTINCT FROM 'completed' AND NEW.status::text = 'completed') THEN
    PERFORM public.charge_mamnoon_commission_on_accept(
      NEW.provider_id,
      NEW.id,
      COALESCE(
        NEW.customer_payable::bigint,
        NEW.customer_price::bigint,
        NEW.price_estimate::bigint
      )
    );
  END IF;

  RETURN NEW;
END;
$function$


CREATE OR REPLACE FUNCTION public.sync_mamnoon_request_commission_from_ledger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_commission bigint := 0;
BEGIN
  IF NEW.status::text = 'completed'
     AND OLD.status::text IS DISTINCT FROM 'completed'
     AND NEW.provider_id IS NOT NULL THEN
    SELECT GREATEST(assessed_iqd - waived_iqd, 0)
    INTO v_commission
    FROM public.mamnoon_revenue_ledger
    WHERE request_id = NEW.id
      AND user_id = NEW.provider_id
      AND revenue_type = CASE
        WHEN NEW.type::text = 'taxi' THEN 'taxi_commission'
        ELSE 'service_commission'
      END
    ORDER BY created_at DESC
    LIMIT 1;

    UPDATE public.service_requests
    SET commission = COALESCE(v_commission, 0)
    WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$function$


DROP TRIGGER IF EXISTS zzz_sync_mamnoon_request_commission ON public.service_requests;
CREATE TRIGGER zzz_sync_mamnoon_request_commission
AFTER UPDATE OF status ON public.service_requests
FOR EACH ROW EXECUTE FUNCTION public.sync_mamnoon_request_commission_from_ledger();

REVOKE ALL ON FUNCTION public.sync_mamnoon_request_commission_from_ledger() FROM PUBLIC, anon, authenticated;
