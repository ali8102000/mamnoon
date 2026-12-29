-- Baly-aligned Naql arrival semantics: keep the shared persisted arrival gate,
-- but notify the customer with the correct provider identity for large vehicles.
CREATE OR REPLACE FUNCTION public.mark_service_request_arrived(_request_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v public.service_requests%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  SELECT *
  INTO v
  FROM public.service_requests
  WHERE id = _request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'request_not_found';
  END IF;

  IF v.provider_id IS DISTINCT FROM auth.uid()
     AND NOT (
       v.type::text = 'service'
       AND public.is_service_request_provider(_request_id, auth.uid())
     ) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  IF v.status <> 'accepted' THEN
    RAISE EXCEPTION 'invalid_status_transition';
  END IF;

  IF v.provider_arrived_at IS NULL THEN
    PERFORM set_config('mamnoon.allow_provider_request_transition', 'true', true);
    UPDATE public.service_requests
    SET provider_arrived_at = now()
    WHERE id = _request_id;
    PERFORM set_config('mamnoon.allow_provider_request_transition', 'false', true);

    INSERT INTO public.notifications(user_id, type, title, body, link, data)
    VALUES (
      v.customer_id,
      'provider_arrived',
      CASE
        WHEN v.type::text = 'taxi' AND v.vehicle_category::text = 'large' THEN 'وصل الناقل'
        WHEN v.type::text = 'taxi' THEN 'وصل الكابتن'
        ELSE 'وصل مقدم الخدمة'
      END,
      CASE
        WHEN v.type::text = 'taxi' AND v.vehicle_category::text = 'large'
          THEN 'وصل الناقل إلى موقع التحميل أو الانطلاق.'
        WHEN v.type::text = 'taxi'
          THEN 'الكابتن وصل إلى نقطة الانطلاق. تقدر تتواصل وياه من داخل ممنون.'
        ELSE 'مقدم الخدمة وصل إلى موقعك.'
      END,
      '/request/' || _request_id,
      jsonb_build_object('request_id', _request_id, 'provider_id', auth.uid())
    );
  END IF;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.mark_service_request_arrived(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_service_request_arrived(uuid) TO authenticated;
