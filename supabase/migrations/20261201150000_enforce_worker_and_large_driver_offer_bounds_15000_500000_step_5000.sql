-- Enforce provider offer bounds in the database, not only in the app UI.
-- Valid offers: IQD 15,000..500,000 in exact IQD 5,000 increments.
-- The minimum is rounded up to the next 5,000 above the customer's entered budget.

CREATE OR REPLACE FUNCTION public.submit_large_vehicle_offer(
  _request_id uuid,
  _price integer,
  _message text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  r public.service_requests%ROWTYPE;
  v_offer uuid;
  v_minimum_price integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'large_driver') THEN
    RAISE EXCEPTION 'large_driver_role_required';
  END IF;

  IF _price IS NULL OR _price < 15000 OR _price > 500000 OR _price % 5000 <> 0 THEN
    RAISE EXCEPTION 'invalid_offer_price';
  END IF;

  IF EXISTS (SELECT 1 FROM public.user_blocks b WHERE b.user_id = auth.uid() AND (b.expires_at IS NULL OR b.expires_at > now())) THEN
    RAISE EXCEPTION 'user_blocked';
  END IF;

  SELECT * INTO r FROM public.service_requests WHERE id = _request_id FOR UPDATE;
  IF NOT FOUND OR r.type::text <> 'taxi' OR r.vehicle_category::text <> 'large'
     OR r.status::text NOT IN ('pending', 'searching') OR r.provider_id IS NOT NULL THEN
    RAISE EXCEPTION 'request_unavailable';
  END IF;
  IF r.customer_id = auth.uid() THEN RAISE EXCEPTION 'cannot_offer_on_own_request'; END IF;

  v_minimum_price := GREATEST(15000, CEIL(GREATEST(COALESCE(r.customer_price, 0), 0)::numeric / 5000)::integer * 5000);
  IF _price < v_minimum_price THEN RAISE EXCEPTION 'invalid_offer_price'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.naqil_profiles dp
    WHERE dp.user_id = auth.uid() AND dp.available = true AND dp.status = 'approved'
      AND dp.vehicle_category::text = 'large'
      AND (r.vehicle_type IS NULL OR dp.vehicle_type = r.vehicle_type)
      AND (dp.suspended_until IS NULL OR dp.suspended_until <= now())
  ) THEN RAISE EXCEPTION 'driver_vehicle_not_eligible'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.service_requests sr
    WHERE sr.provider_id = auth.uid() AND sr.provider_role = 'large_driver'
      AND sr.status IN ('accepted', 'in_progress')
  ) THEN RAISE EXCEPTION 'provider_has_active_request'; END IF;

  UPDATE public.request_offers
  SET proposed_price = _price,
      offer_message = NULLIF(LEFT(TRIM(COALESCE(_message, '')), 500), ''),
      status = 'pending', sent_at = now(), expires_at = now() + interval '24 hours', responded_at = NULL
  WHERE request_id = _request_id AND provider_id = auth.uid() AND provider_role = 'large_driver'
    AND status IN ('pending', 'rejected', 'expired')
  RETURNING id INTO v_offer;
  IF v_offer IS NULL THEN RAISE EXCEPTION 'request_offer_expired'; END IF;

  INSERT INTO public.notifications(user_id, type, title, body, link, data)
  VALUES (r.customer_id, 'large_vehicle_price_offer', 'عرض سعر لسيارتك الكبيرة',
    'أرسل صاحب سيارة عرضاً بقيمة ' || _price::text || ' دينار.', '/request/' || r.id::text,
    jsonb_build_object('request_id', r.id, 'offer_id', v_offer, 'price_iqd', _price));
  RETURN v_offer;
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_worker_service_offer(
  _request_id uuid,
  _price integer,
  _message text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  r public.service_requests%ROWTYPE;
  wp public.worker_profiles%ROWTYPE;
  v_offer uuid;
  v_minimum_price integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'worker') THEN
    RAISE EXCEPTION 'worker_role_required';
  END IF;
  IF _price IS NULL OR _price < 15000 OR _price > 500000 OR _price % 5000 <> 0 THEN
    RAISE EXCEPTION 'invalid_offer_price';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_blocks b WHERE b.user_id = auth.uid() AND (b.expires_at IS NULL OR b.expires_at > now())) THEN
    RAISE EXCEPTION 'user_blocked';
  END IF;

  SELECT * INTO r FROM public.service_requests WHERE id = _request_id FOR UPDATE;
  IF NOT FOUND OR r.type::text <> 'service' OR r.pricing_mode <> 'negotiable'
     OR r.status::text NOT IN ('pending', 'searching') OR r.provider_id IS NOT NULL THEN
    RAISE EXCEPTION 'service_offer_unavailable';
  END IF;
  IF r.customer_id = auth.uid() THEN RAISE EXCEPTION 'cannot_offer_on_own_request'; END IF;

  v_minimum_price := GREATEST(15000, CEIL(GREATEST(COALESCE(r.customer_price, 0), 0)::numeric / 5000)::integer * 5000);
  IF _price < v_minimum_price THEN RAISE EXCEPTION 'invalid_offer_price'; END IF;

  SELECT * INTO wp FROM public.worker_profiles
  WHERE user_id = auth.uid() AND status = 'approved' AND available = true
    AND (suspended_until IS NULL OR suspended_until <= now())
    AND (r.level_required IS NULL OR level = r.level_required)
    AND EXISTS (SELECT 1 FROM public.worker_services ws WHERE ws.worker_id = auth.uid() AND ws.service_id = r.service_id)
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'worker_not_eligible'; END IF;
  IF COALESCE(wp.team_size, 1) < GREATEST(COALESCE(r.workers_count, 1), 1) THEN
    RAISE EXCEPTION 'worker_team_capacity_insufficient';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.service_requests sr WHERE sr.provider_id = auth.uid()
      AND sr.provider_role = 'worker' AND sr.status IN ('pending', 'searching', 'accepted', 'in_progress')
  ) OR EXISTS (
    SELECT 1 FROM public.service_request_providers srp
    JOIN public.service_requests sr ON sr.id = srp.request_id
    WHERE srp.provider_id = auth.uid() AND sr.status IN ('pending', 'searching', 'accepted', 'in_progress')
  ) THEN RAISE EXCEPTION 'provider_has_active_request'; END IF;

  UPDATE public.request_offers
  SET proposed_price = _price,
      offer_message = NULLIF(LEFT(TRIM(COALESCE(_message, '')), 500), ''),
      status = 'pending', sent_at = now(), expires_at = now() + interval '24 hours', responded_at = NULL
  WHERE request_id = _request_id AND provider_id = auth.uid() AND provider_role = 'worker'
    AND status IN ('pending', 'rejected', 'expired')
  RETURNING id INTO v_offer;
  IF v_offer IS NULL THEN RAISE EXCEPTION 'request_offer_expired'; END IF;

  INSERT INTO public.notifications(user_id, type, title, body, link, data)
  VALUES (r.customer_id, 'worker_service_price_offer', 'عرض سعر لخدمتك',
    'أرسل الفني عرضاً بقيمة ' || _price::text || ' دينار.', '/request/' || r.id::text,
    jsonb_build_object('request_id', r.id, 'offer_id', v_offer, 'price_iqd', _price, 'provider_role', 'worker'));
  RETURN v_offer;
END;
$function$;
