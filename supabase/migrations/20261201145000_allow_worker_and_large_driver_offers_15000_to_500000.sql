-- Align provider offer validation for both Usta (worker) and Naqil (large_driver).
-- Valid offers are 15,000..500,000 IQD in 5,000 IQD increments.
-- Keep customer-entered large-vehicle request budget shortcuts unchanged; only
-- allow negotiated offer values when a large-driver offer is accepted.

CREATE OR REPLACE FUNCTION public.guard_request_offer_proposed_price()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_role text;
BEGIN
  SELECT ur.role::text INTO v_role
  FROM public.user_roles ur
  WHERE ur.user_id = NEW.provider_id
    AND ur.role::text IN ('large_driver', 'worker')
  LIMIT 1;

  IF NEW.proposed_price IS NOT NULL AND v_role IN ('large_driver', 'worker') THEN
    IF NEW.proposed_price < 15000
       OR NEW.proposed_price > 500000
       OR NEW.proposed_price % 5000 <> 0 THEN
      RAISE EXCEPTION 'سعر العرض يجب أن يكون من 15000 إلى 500000 دينار وبزيادة 5000 دينار';
    END IF;
  ELSIF NEW.proposed_price IS NOT NULL AND
    (NEW.proposed_price < 250 OR NEW.proposed_price > 50000 OR NEW.proposed_price % 250 <> 0) THEN
    RAISE EXCEPTION 'سعر العرض غير صالح';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_large_vehicle_customer_price()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF current_setting('mamnoon.allow_request_urgency', true) = 'true' THEN
    RETURN NEW;
  END IF;

  IF NEW.type::text = 'taxi'
     AND NEW.vehicle_category::text = 'large'
     AND NEW.customer_price IS NOT NULL THEN
    -- An accepted large-driver offer replaces the original customer budget
    -- with the negotiated offer price, so validate it using the offer range.
    IF NEW.provider_role::text = 'large_driver'
       AND NEW.provider_id IS NOT NULL
       AND NEW.status::text = 'accepted' THEN
      IF NEW.customer_price < 15000
         OR NEW.customer_price > 500000
         OR NEW.customer_price % 5000 <> 0 THEN
        RAISE EXCEPTION 'سعر العرض يجب أن يكون من 15000 إلى 500000 دينار وبزيادة 5000 دينار';
      END IF;
    ELSIF NEW.customer_price NOT IN (15000, 25000, 35000, 50000, 60000, 75000, 100000, 125000, 150000) THEN
      RAISE EXCEPTION 'ميزانية الزبون يجب أن تكون واحدة من الاختصارات المتاحة';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
