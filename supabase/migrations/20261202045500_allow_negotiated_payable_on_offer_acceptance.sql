CREATE OR REPLACE FUNCTION public.prevent_request_coupon_tampering()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.coupon_code IS DISTINCT FROM OLD.coupon_code
     OR NEW.coupon_id IS DISTINCT FROM OLD.coupon_id
     OR NEW.coupon_discount IS DISTINCT FROM OLD.coupon_discount THEN
    RAISE EXCEPTION 'لا يمكن تعديل الكوبون أو الخصم بعد إرسال الطلب';
  END IF;

  -- Permit payable changes only inside trusted transactional workflows.
  IF NEW.customer_payable IS DISTINCT FROM OLD.customer_payable
     AND current_setting('mamnoon.allow_dispatch_retry', true) IS DISTINCT FROM 'true'
     AND current_setting('mamnoon.allow_request_urgency', true) IS DISTINCT FROM 'true'
     AND current_setting('mamnoon.allow_large_vehicle_accept', true) IS DISTINCT FROM 'true'
     AND current_setting('mamnoon.allow_worker_service_offer_accept', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'لا يمكن تعديل المبلغ المستحق بعد إرسال الطلب';
  END IF;

  RETURN NEW;
END;
$function$;
