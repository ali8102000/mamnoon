-- Strict provider wallet eligibility for all provider roles.
-- Offers are filtered before they can create provider notifications or appear in incoming lists.
CREATE OR REPLACE FUNCTION public.mamnoon_provider_can_cover_request_commission(
  _provider_id uuid, _request_id uuid, _proposed_price bigint DEFAULT NULL
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_request public.service_requests%ROWTYPE;
  v_role text;
  v_governorate text;
  v_event text;
  v_base bigint;
  v_rate numeric(7,4) := 0;
  v_charge_percent numeric(7,4) := 100;
  v_override numeric(7,4);
  v_override_found boolean := false;
  v_commission bigint := 0;
  v_balance bigint;
  v_policy public.mamnoon_commission_policies%ROWTYPE;
BEGIN
  IF _provider_id IS NULL OR _request_id IS NULL THEN RETURN false; END IF;
  SELECT * INTO v_request FROM public.service_requests WHERE id = _request_id;
  IF NOT FOUND THEN RETURN false; END IF;

  v_role := NULLIF(btrim(v_request.provider_role), '');
  IF v_role IS NULL THEN
    v_role := CASE
      WHEN v_request.type::text = 'taxi' AND v_request.vehicle_category::text = 'large' THEN 'large_driver'
      WHEN v_request.type::text = 'taxi' THEN 'driver'
      WHEN v_request.type::text = 'service' THEN 'worker'
      ELSE NULL END;
  END IF;
  IF v_role NOT IN ('driver','large_driver','worker')
     OR NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_provider_id AND role::text=v_role) THEN
    RETURN false;
  END IF;

  SELECT balance_iqd INTO v_balance FROM public.account_wallets
  WHERE user_id=_provider_id FOR UPDATE;
  IF NOT FOUND OR v_balance <= -5000 THEN RETURN false; END IF;

  v_base := COALESCE(_proposed_price, v_request.customer_payable::bigint,
    v_request.customer_price::bigint, v_request.price_estimate::bigint, 0);
  -- Fail closed if the request has no reliable amount from which to calculate commission.
  IF v_base <= 0 THEN RETURN false; END IF;

  v_governorate := COALESCE(v_request.governorate_key,
    (SELECT governorate_key FROM public.profiles WHERE id=_provider_id));
  v_event := CASE WHEN v_request.type::text='taxi' THEN 'taxi_acceptance' ELSE 'service_acceptance' END;

  SELECT * INTO v_policy FROM public.mamnoon_commission_policies p
  WHERE p.is_enabled=true AND p.collection_event IN (v_event,'all_acceptance')
    AND (p.starts_at IS NULL OR p.starts_at<=now()) AND (p.ends_at IS NULL OR p.ends_at>now())
    AND ((p.scope_type='governorate_role' AND p.scope_key=COALESCE(v_governorate,'')||':'||v_role)
      OR (p.scope_type='governorate' AND p.scope_key=v_governorate)
      OR (p.scope_type='role' AND p.scope_key=v_role)
      OR (p.scope_type='global' AND p.scope_key IS NULL))
  ORDER BY CASE p.scope_type WHEN 'governorate_role' THEN 1 WHEN 'governorate' THEN 2 WHEN 'role' THEN 3 ELSE 4 END,
    CASE WHEN p.collection_event='all_acceptance' THEN 1 ELSE 0 END
  LIMIT 1;
  IF NOT FOUND THEN RETURN true; END IF;

  v_rate:=v_policy.commission_rate_percent;
  v_charge_percent:=v_policy.commission_charge_percent;
  SELECT commission_charge_percent INTO v_override FROM public.mamnoon_user_fee_overrides
  WHERE user_id=_provider_id AND revoked_at IS NULL AND starts_at<=now()
    AND (ends_at IS NULL OR ends_at>now())
  ORDER BY starts_at DESC,created_at DESC LIMIT 1;
  v_override_found:=FOUND;
  IF v_override_found THEN v_charge_percent:=v_override;
  ELSIF EXISTS (SELECT 1 FROM public.mamnoon_user_trial_entitlements t
    WHERE t.user_id=_provider_id AND t.account_role=v_role AND t.starts_at<=now()
      AND t.ends_at>now() AND (t.governorate_key IS NULL OR t.governorate_key=v_governorate)) THEN
    v_charge_percent:=0;
  END IF;

  v_commission:=round((v_base::numeric*v_rate/100*v_charge_percent/100)/250)::bigint*250;
  IF v_commission<=0 THEN RETURN true; END IF;
  RETURN (v_balance-v_commission)>=-5000;
END;
$function$;
REVOKE ALL ON FUNCTION public.mamnoon_provider_can_cover_request_commission(uuid,uuid,bigint) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.mamnoon_guard_provider_offer_wallet_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE v_should_check boolean := false;
BEGIN
  IF NEW.status::text <> 'pending' THEN RETURN NEW; END IF;
  IF TG_OP='INSERT' THEN v_should_check:=true;
  ELSE
    v_should_check:=OLD.status::text IS DISTINCT FROM NEW.status::text
      OR OLD.provider_id IS DISTINCT FROM NEW.provider_id
      OR OLD.proposed_price IS DISTINCT FROM NEW.proposed_price;
  END IF;
  IF v_should_check AND NOT public.mamnoon_provider_can_cover_request_commission(
    NEW.provider_id,NEW.request_id,NEW.proposed_price::bigint
  ) THEN RETURN NULL; END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.mamnoon_guard_provider_offer_wallet_limit() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS mamnoon_guard_provider_offer_wallet_limit ON public.request_offers;
CREATE TRIGGER mamnoon_guard_provider_offer_wallet_limit
BEFORE INSERT OR UPDATE OF status,provider_id,proposed_price ON public.request_offers
FOR EACH ROW EXECUTE FUNCTION public.mamnoon_guard_provider_offer_wallet_limit();

CREATE OR REPLACE FUNCTION public.mamnoon_guard_provider_wallet_acceptance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE v_proposed_price bigint;
BEGIN
  IF NEW.status::text='accepted' AND NEW.provider_id IS NOT NULL
     AND (OLD.status::text IS DISTINCT FROM 'accepted' OR OLD.provider_id IS DISTINCT FROM NEW.provider_id)
     AND EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id=NEW.provider_id
       AND ur.role::text IN ('driver','large_driver','worker')) THEN
    SELECT ro.proposed_price::bigint INTO v_proposed_price
    FROM public.request_offers ro WHERE ro.request_id=NEW.id AND ro.provider_id=NEW.provider_id
      AND ro.status IN ('pending','accepted')
    ORDER BY ro.sent_at DESC NULLS LAST LIMIT 1;
    IF NOT public.mamnoon_provider_can_cover_request_commission(NEW.provider_id,NEW.id,v_proposed_price) THEN
      RAISE EXCEPTION 'provider_wallet_commission_unaffordable';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.mamnoon_guard_provider_wallet_acceptance() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS aaa_guard_provider_wallet_acceptance ON public.service_requests;
CREATE TRIGGER aaa_guard_provider_wallet_acceptance
BEFORE UPDATE OF status,provider_id ON public.service_requests
FOR EACH ROW EXECUTE FUNCTION public.mamnoon_guard_provider_wallet_acceptance();

CREATE OR REPLACE FUNCTION public.mamnoon_guard_provider_online_wallet()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE v_balance bigint;
BEGIN
  IF NEW.status::text='online' THEN
    SELECT balance_iqd INTO v_balance FROM public.account_wallets
    WHERE user_id=NEW.user_id FOR UPDATE;
    IF NOT FOUND OR v_balance<=-5000 THEN RAISE EXCEPTION 'provider_wallet_debt_limit_reached'; END IF;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.mamnoon_guard_provider_online_wallet() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS mamnoon_guard_provider_online_wallet ON public.provider_presence_roles;
CREATE TRIGGER mamnoon_guard_provider_online_wallet
BEFORE INSERT OR UPDATE OF status ON public.provider_presence_roles
FOR EACH ROW EXECUTE FUNCTION public.mamnoon_guard_provider_online_wallet();

CREATE OR REPLACE FUNCTION public.mamnoon_guard_provider_profile_availability_wallet()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE v_balance bigint;
BEGIN
  IF NEW.available IS TRUE THEN
    SELECT balance_iqd INTO v_balance FROM public.account_wallets
    WHERE user_id=NEW.user_id FOR UPDATE;
    IF NOT FOUND OR v_balance<=-5000 THEN RAISE EXCEPTION 'provider_wallet_debt_limit_reached'; END IF;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.mamnoon_guard_provider_profile_availability_wallet() FROM PUBLIC,anon,authenticated;

DROP TRIGGER IF EXISTS mamnoon_guard_driver_profile_availability_wallet ON public.driver_profiles;
CREATE TRIGGER mamnoon_guard_driver_profile_availability_wallet
BEFORE INSERT OR UPDATE OF available ON public.driver_profiles
FOR EACH ROW EXECUTE FUNCTION public.mamnoon_guard_provider_profile_availability_wallet();
DROP TRIGGER IF EXISTS mamnoon_guard_naqil_profile_availability_wallet ON public.naqil_profiles;
CREATE TRIGGER mamnoon_guard_naqil_profile_availability_wallet
BEFORE INSERT OR UPDATE OF available ON public.naqil_profiles
FOR EACH ROW EXECUTE FUNCTION public.mamnoon_guard_provider_profile_availability_wallet();
DROP TRIGGER IF EXISTS mamnoon_guard_worker_profile_availability_wallet ON public.worker_profiles;
CREATE TRIGGER mamnoon_guard_worker_profile_availability_wallet
BEFORE INSERT OR UPDATE OF available ON public.worker_profiles
FOR EACH ROW EXECUTE FUNCTION public.mamnoon_guard_provider_profile_availability_wallet();

CREATE OR REPLACE FUNCTION public.mamnoon_disable_provider_at_wallet_debt_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF NEW.balance_iqd<=-5000 THEN
    UPDATE public.driver_profiles SET available=false WHERE user_id=NEW.user_id AND available IS DISTINCT FROM false;
    UPDATE public.naqil_profiles SET available=false WHERE user_id=NEW.user_id AND available IS DISTINCT FROM false;
    UPDATE public.worker_profiles SET available=false WHERE user_id=NEW.user_id AND available IS DISTINCT FROM false;
    UPDATE public.provider_presence_roles SET status='offline' WHERE user_id=NEW.user_id AND status='online';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.mamnoon_disable_provider_at_wallet_debt_limit() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.mamnoon_cancel_unaffordable_provider_offers()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE v_cancelled integer := 0;
BEGIN
  IF NEW.balance_iqd IS DISTINCT FROM OLD.balance_iqd THEN
    UPDATE public.request_offers ro SET status='cancelled',responded_at=now()
    WHERE ro.provider_id=NEW.user_id AND ro.status='pending'
      AND NOT public.mamnoon_provider_can_cover_request_commission(ro.provider_id,ro.request_id,ro.proposed_price::bigint);
    GET DIAGNOSTICS v_cancelled=ROW_COUNT;
    IF v_cancelled>0 AND NEW.balance_iqd>-5000 THEN
      INSERT INTO public.notifications(user_id,type,title,body,link,data)
      VALUES(NEW.user_id,'wallet_commission_capacity_low','رصيد المحفظة لا يكفي لبعض الطلبات',
        'ألغينا عروضاً لم تعد عمولتها ضمن الحد المتاح في محفظتك. اشحن المحفظة حتى تستقبل طلبات أكثر.',
        '/wallet',jsonb_build_object('balance_iqd',NEW.balance_iqd,'cancelled_offers',v_cancelled));
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.mamnoon_cancel_unaffordable_provider_offers() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS mamnoon_cancel_unaffordable_provider_offers ON public.account_wallets;
CREATE TRIGGER mamnoon_cancel_unaffordable_provider_offers
AFTER UPDATE OF balance_iqd ON public.account_wallets
FOR EACH ROW EXECUTE FUNCTION public.mamnoon_cancel_unaffordable_provider_offers();

CREATE OR REPLACE FUNCTION public.mamnoon_pause_provider_offers_at_wallet_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE v_cancelled integer := 0;
BEGIN
  IF OLD.balance_iqd>-5000 AND NEW.balance_iqd<=-5000 THEN
    UPDATE public.request_offers SET status='cancelled',responded_at=now()
    WHERE provider_id=NEW.user_id AND status='pending';
    GET DIAGNOSTICS v_cancelled=ROW_COUNT;
    INSERT INTO public.notifications(user_id,type,title,body,link,data)
    VALUES(NEW.user_id,'wallet_commission_limit_reached','توقف استقبال الطلبات',
      'وصل رصيد محفظتك إلى الحد الأدنى -5,000 د.ع. أوقفنا التوفّر ولن تصلك طلبات جديدة. اشحن محفظتك لإعادة استقبال المهمات.',
      '/wallet',jsonb_build_object('balance_iqd',NEW.balance_iqd,'cancelled_pending_offers',v_cancelled));
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.mamnoon_pause_provider_offers_at_wallet_limit() FROM PUBLIC,anon,authenticated;
