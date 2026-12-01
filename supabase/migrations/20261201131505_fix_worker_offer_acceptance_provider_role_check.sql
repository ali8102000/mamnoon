-- Fix customer-side acceptance of technician offers.
-- has_role() is caller-scoped and therefore checks the customer here, not the
-- technician whose offer is being accepted. Verify the provider's persisted
-- role directly in user_roles while retaining all existing eligibility guards.

CREATE OR REPLACE FUNCTION public.accept_worker_service_offer(_offer_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  o public.request_offers%ROWTYPE;
  r public.service_requests%ROWTYPE;
  wp public.worker_profiles%ROWTYPE;
  v_customer uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;

  SELECT * INTO o
  FROM public.request_offers
  WHERE id = _offer_id
  FOR UPDATE;

  IF NOT FOUND OR o.proposed_price IS NULL OR o.provider_role <> 'worker'
     OR o.status <> 'pending' OR o.expires_at <= now() THEN
    RAISE EXCEPTION 'offer_unavailable';
  END IF;

  SELECT * INTO r
  FROM public.service_requests
  WHERE id = o.request_id
  FOR UPDATE;

  IF NOT FOUND OR r.customer_id <> auth.uid() OR r.type::text <> 'service'
     OR r.pricing_mode <> 'negotiable'
     OR r.status::text NOT IN ('pending','searching') OR r.provider_id IS NOT NULL THEN
    RAISE EXCEPTION 'request_unavailable';
  END IF;

  PERFORM pg_advisory_xact_lock(91840060);

  SELECT * INTO wp
  FROM public.worker_profiles
  WHERE user_id = o.provider_id
    AND status = 'approved'
    AND available = true
    AND (suspended_until IS NULL OR suspended_until <= now())
    AND (r.level_required IS NULL OR level = r.level_required)
    AND EXISTS (
      SELECT 1 FROM public.worker_services ws
      WHERE ws.worker_id = o.provider_id AND ws.service_id = r.service_id
    )
  FOR UPDATE;

  IF NOT FOUND OR NOT EXISTS (
    SELECT 1
    FROM public.user_roles role_check_worker
    WHERE role_check_worker.user_id = o.provider_id
      AND role_check_worker.role = 'worker'::public.app_role
  ) THEN
    RAISE EXCEPTION 'worker_not_eligible';
  END IF;

  IF coalesce(wp.team_size, 1) < greatest(coalesce(r.workers_count, 1), 1) THEN
    RAISE EXCEPTION 'worker_team_capacity_insufficient';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_blocks b
    WHERE b.user_id = o.provider_id
      AND (b.expires_at IS NULL OR b.expires_at > now())
  )
  OR EXISTS (
    SELECT 1 FROM public.service_requests sr
    WHERE sr.provider_id = o.provider_id
      AND sr.provider_role = 'worker'
      AND sr.status IN ('pending','searching','accepted','in_progress')
  )
  OR EXISTS (
    SELECT 1
    FROM public.service_request_providers srp
    JOIN public.service_requests sr ON sr.id = srp.request_id
    WHERE srp.provider_id = o.provider_id
      AND sr.status IN ('pending','searching','accepted','in_progress')
  ) THEN
    RAISE EXCEPTION 'worker_no_longer_eligible';
  END IF;

  PERFORM set_config('mamnoon.allow_worker_service_offer_accept', 'true', true);
  PERFORM set_config('mamnoon.allow_provider_request_transition', 'true', true);

  UPDATE public.service_requests sr
  SET provider_id = o.provider_id,
      provider_role = 'worker',
      status = 'accepted',
      accepted_at = now(),
      customer_price = o.proposed_price,
      customer_payable = o.proposed_price,
      price_estimate = o.proposed_price,
      pricing_mode = 'fixed',
      updated_at = now()
  WHERE sr.id = r.id
    AND sr.provider_id IS NULL
    AND sr.status::text IN ('pending','searching')
  RETURNING sr.customer_id INTO v_customer;

  PERFORM set_config('mamnoon.allow_provider_request_transition', 'false', true);
  PERFORM set_config('mamnoon.allow_worker_service_offer_accept', 'false', true);

  IF v_customer IS NULL THEN RAISE EXCEPTION 'request_unavailable'; END IF;

  INSERT INTO public.service_request_providers(request_id, provider_id, team_size, accepted_at)
  VALUES (r.id, o.provider_id, greatest(coalesce(r.workers_count, 1), 1), now())
  ON CONFLICT (request_id, provider_id)
  DO UPDATE SET team_size = EXCLUDED.team_size, accepted_at = EXCLUDED.accepted_at;

  INSERT INTO public.chats(request_id, customer_id, provider_id)
  VALUES (r.id, v_customer, o.provider_id)
  ON CONFLICT (request_id)
  DO UPDATE SET provider_id = EXCLUDED.provider_id, updated_at = now();

  UPDATE public.request_offers
  SET status = CASE WHEN id = _offer_id THEN 'accepted' ELSE 'cancelled' END,
      responded_at = now()
  WHERE request_id = r.id AND status = 'pending';

  INSERT INTO public.notifications(user_id, type, title, body, link, data)
  VALUES (
    o.provider_id,
    'worker_service_offer_accepted',
    'تم قبول عرضك',
    'وافق الزبون على عرضك. افتح الطلب للتواصل والبدء.',
    '/request/' || r.id::text,
    jsonb_build_object('request_id', r.id, 'offer_id', _offer_id, 'price_iqd', o.proposed_price)
  );

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.accept_worker_service_offer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_worker_service_offer(uuid) TO authenticated;
