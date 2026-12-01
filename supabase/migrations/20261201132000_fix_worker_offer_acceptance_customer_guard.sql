CREATE OR REPLACE FUNCTION public.guard_customer_request_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

  IF current_setting('mamnoon.allow_worker_service_offer_accept', true) = 'true'
     AND auth.uid() = OLD.customer_id AND OLD.type::text = 'service' AND NEW.type::text = 'service'
     AND OLD.provider_id IS NULL AND NEW.provider_id IS NOT NULL AND NEW.provider_role = 'worker'
     AND OLD.status IN ('pending', 'searching') AND NEW.status = 'accepted'
     AND NEW.customer_price IS NOT NULL AND NEW.customer_price > 0
     AND NEW.customer_id IS NOT DISTINCT FROM OLD.customer_id
     AND NEW.service_id IS NOT DISTINCT FROM OLD.service_id
     AND NEW.vehicle_category IS NOT DISTINCT FROM OLD.vehicle_category
     AND NEW.vehicle_type IS NOT DISTINCT FROM OLD.vehicle_type
     AND NEW.pickup_lat IS NOT DISTINCT FROM OLD.pickup_lat
     AND NEW.pickup_lng IS NOT DISTINCT FROM OLD.pickup_lng
     AND NEW.dest_lat IS NOT DISTINCT FROM OLD.dest_lat
     AND NEW.dest_lng IS NOT DISTINCT FROM OLD.dest_lng
     AND NEW.commission IS NOT DISTINCT FROM OLD.commission
     AND NEW.completed_at IS NOT DISTINCT FROM OLD.completed_at
     AND NEW.coupon_id IS NOT DISTINCT FROM OLD.coupon_id
     AND NEW.coupon_code IS NOT DISTINCT FROM OLD.coupon_code
     AND NEW.coupon_discount IS NOT DISTINCT FROM OLD.coupon_discount THEN
    RETURN NEW;
  END IF;

  IF current_setting('mamnoon.allow_service_staffing_close', true) = 'true'
     AND auth.uid() = OLD.customer_id
     AND OLD.customer_id = NEW.customer_id
     AND OLD.type::text = 'service'
     AND OLD.status IN ('pending', 'searching')
     AND NEW.status = 'accepted'
     AND NEW.provider_id IS NOT DISTINCT FROM OLD.provider_id
     AND (to_jsonb(NEW) - ARRAY['status', 'accepted_at', 'updated_at', 'staffing_search_paused_at'])
         IS NOT DISTINCT FROM
         (to_jsonb(OLD) - ARRAY['status', 'accepted_at', 'updated_at', 'staffing_search_paused_at']) THEN
    RETURN NEW;
  END IF;


  IF current_setting('mamnoon.allow_request_urgency', true) = 'true'
     AND auth.uid() = OLD.customer_id
     AND OLD.customer_id = NEW.customer_id
     AND OLD.provider_id IS NULL AND NEW.provider_id IS NULL
     AND OLD.status IN ('pending','searching')
     AND NEW.status = OLD.status THEN
    IF NEW.type IS DISTINCT FROM OLD.type
       OR NEW.service_id IS DISTINCT FROM OLD.service_id
       OR NEW.vehicle_category IS DISTINCT FROM OLD.vehicle_category
       OR NEW.vehicle_type IS DISTINCT FROM OLD.vehicle_type
       OR NEW.pickup_lat IS DISTINCT FROM OLD.pickup_lat
       OR NEW.pickup_lng IS DISTINCT FROM OLD.pickup_lng
       OR NEW.dest_lat IS DISTINCT FROM OLD.dest_lat
       OR NEW.dest_lng IS DISTINCT FROM OLD.dest_lng
       OR NEW.commission IS DISTINCT FROM OLD.commission
       OR NEW.accepted_at IS DISTINCT FROM OLD.accepted_at
       OR NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN
      RAISE EXCEPTION 'request_urgency_immutable_fields_changed';
    END IF;
    RETURN NEW;
  END IF;

  IF current_setting('mamnoon.allow_request_price_raise', true) = 'true'
     AND auth.uid() = OLD.customer_id
     AND OLD.status IN ('pending', 'searching')
     AND OLD.provider_id IS NULL
     AND NEW.status = OLD.status THEN
    IF (to_jsonb(NEW) - ARRAY['customer_price', 'pricing_mode', 'price_estimate', 'customer_payable', 'taxi_urgency_enabled', 'taxi_urgency_percent', 'updated_at'])
       IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['customer_price', 'pricing_mode', 'price_estimate', 'customer_payable', 'taxi_urgency_enabled', 'taxi_urgency_percent', 'updated_at']) THEN
      RAISE EXCEPTION 'request_price_raise_changed_immutable_fields';
    END IF;
    RETURN NEW;
  END IF;

  IF current_setting('mamnoon.allow_large_vehicle_accept', true) = 'true'
     AND OLD.vehicle_category::text = 'large'
     AND NEW.vehicle_category::text = 'large'
     AND auth.uid() = OLD.customer_id THEN
    RETURN NEW;
  END IF;

  IF current_setting('mamnoon.allow_dispatch_retry', true) = 'true'
     AND auth.uid() = OLD.customer_id
     AND OLD.status = 'cancelled'
     AND NEW.status = 'searching' THEN
    IF NEW.customer_id IS DISTINCT FROM OLD.customer_id
       OR NEW.provider_id IS DISTINCT FROM OLD.provider_id
       OR NEW.type IS DISTINCT FROM OLD.type
       OR NEW.service_id IS DISTINCT FROM OLD.service_id
       OR NEW.vehicle_category IS DISTINCT FROM OLD.vehicle_category
       OR NEW.vehicle_type IS DISTINCT FROM OLD.vehicle_type
       OR NEW.pickup_lat IS DISTINCT FROM OLD.pickup_lat
       OR NEW.pickup_lng IS DISTINCT FROM OLD.pickup_lng
       OR NEW.dest_lat IS DISTINCT FROM OLD.dest_lat
       OR NEW.dest_lng IS DISTINCT FROM OLD.dest_lng THEN
      RAISE EXCEPTION 'retry_request_immutable_fields_changed';
    END IF;
    RETURN NEW;
  END IF;

  IF auth.uid() IS NOT NULL AND auth.uid() = OLD.provider_id THEN
    IF current_setting('mamnoon.allow_provider_request_transition', true) = 'true' THEN
      RETURN NEW;
    END IF;
    IF pg_trigger_depth() > 1
       AND (to_jsonb(NEW) - ARRAY['commission', 'updated_at'])
           = (to_jsonb(OLD) - ARRAY['commission', 'updated_at']) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'provider_request_update_requires_rpc';
  END IF;

  IF auth.uid() IS DISTINCT FROM NEW.customer_id THEN
    RETURN NEW;
  END IF;

  IF NEW.customer_id IS DISTINCT FROM OLD.customer_id THEN RAISE EXCEPTION 'customer_id_immutable'; END IF;
  IF NEW.provider_id IS DISTINCT FROM OLD.provider_id THEN RAISE EXCEPTION 'provider_id_readonly_for_customer'; END IF;
  IF NEW.type IS DISTINCT FROM OLD.type THEN RAISE EXCEPTION 'type_immutable'; END IF;
  IF NEW.service_id IS DISTINCT FROM OLD.service_id THEN RAISE EXCEPTION 'service_id_immutable'; END IF;
  IF NEW.price_estimate IS DISTINCT FROM OLD.price_estimate THEN RAISE EXCEPTION 'price_readonly_for_customer'; END IF;
  IF NEW.commission IS DISTINCT FROM OLD.commission THEN RAISE EXCEPTION 'commission_readonly'; END IF;
  IF NEW.accepted_at IS DISTINCT FROM OLD.accepted_at THEN RAISE EXCEPTION 'accepted_at_readonly'; END IF;
  IF NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN RAISE EXCEPTION 'completed_at_readonly'; END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'cancelled'
       AND OLD.type::text = 'taxi'
       AND OLD.status = 'in_progress' THEN
      RAISE EXCEPTION 'taxi_trip_already_started';
    END IF;
    IF NOT (NEW.status = 'cancelled' AND OLD.status IN ('pending','searching','accepted','in_progress')) THEN
      RAISE EXCEPTION 'invalid_status_transition_for_customer';
    END IF;
    NEW.cancelled_by := auth.uid();
  END IF;

  RETURN NEW;
END;
$function$
