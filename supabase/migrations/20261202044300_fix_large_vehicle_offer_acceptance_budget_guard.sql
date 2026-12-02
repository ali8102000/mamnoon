CREATE OR REPLACE FUNCTION public.guard_large_vehicle_customer_price()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $function$
BEGIN
  IF current_setting('mamnoon.allow_request_urgency', true) = 'true' THEN
    RETURN NEW;
  END IF;

  IF NEW.type::text = 'taxi'
     AND NEW.vehicle_category::text = 'large'
     AND NEW.customer_price IS NOT NULL THEN
    -- Preset budgets apply only while the request is unassigned.
    -- After a provider accepts an offer, customer_price is the negotiated
    -- fare; the acceptance RPC validates the provider's offer range/step.
    IF TG_OP = 'UPDATE'
       AND OLD.provider_id IS NULL
       AND NEW.provider_id IS NOT NULL
       AND OLD.status::text IN ('pending', 'searching')
       AND NEW.status::text = 'accepted' THEN
      RETURN NEW;
    END IF;

    IF NEW.customer_price NOT IN (15000, 25000, 35000, 50000, 60000, 75000, 100000, 125000, 150000) THEN
      RAISE EXCEPTION 'ميزانية الزبون يجب أن تكون واحدة من الاختصارات المتاحة';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
