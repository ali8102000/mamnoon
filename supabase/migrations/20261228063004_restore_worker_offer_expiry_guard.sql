-- Restore the server-side expiry guard for customer rejection of technician offers.
-- The accepted-offer RPC already rejects expired offers; rejection must enforce
-- the same deadline so an expired offer cannot be mutated after its validity window.

CREATE OR REPLACE FUNCTION public.reject_worker_service_offer(_offer_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  o public.request_offers%ROWTYPE;
  r public.service_requests%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;

  SELECT * INTO o
  FROM public.request_offers
  WHERE id = _offer_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'offer_unavailable'; END IF;

  SELECT * INTO r
  FROM public.service_requests
  WHERE id = o.request_id
  FOR UPDATE;
  IF NOT FOUND OR r.customer_id <> auth.uid()
     OR r.type::text <> 'service'
     OR r.pricing_mode::text <> 'negotiable'
     OR r.status::text NOT IN ('pending','searching')
     OR r.provider_id IS NOT NULL THEN
    RAISE EXCEPTION 'service_offer_unavailable';
  END IF;

  SELECT * INTO o
  FROM public.request_offers
  WHERE id = _offer_id AND request_id = r.id
  FOR UPDATE;
  IF NOT FOUND OR o.status <> 'pending'
     OR o.expires_at <= now()
     OR o.provider_role <> 'worker' THEN
    RAISE EXCEPTION 'offer_unavailable';
  END IF;

  UPDATE public.request_offers
  SET status = 'rejected', responded_at = now()
  WHERE id = _offer_id AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'offer_unavailable'; END IF;

  INSERT INTO public.notifications(user_id, type, title, body, link, data)
  VALUES (
    o.provider_id,
    'worker_service_offer_rejected',
    'تم رفض عرضك',
    'لم يوافق الزبون على عرضك. يمكنك مراجعة التفاصيل وتقديم عرض آخر إذا كان الطلب متاحاً.',
    '/request/' || r.id::text,
    jsonb_build_object('request_id', r.id, 'offer_id', _offer_id, 'provider_role', 'worker')
  );

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.reject_worker_service_offer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_worker_service_offer(uuid) TO authenticated;
