-- Resolve role-specific push destinations before falling back to generic app routing.
-- Request notifications are routed by the actual recipient's request role.
-- Provider mission notices carry an explicit app_variant.
DO $migration$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  v_old := $old$v_target_variant := CASE
    WHEN NEW.type = 'ride_offer' THEN 'large_driver'
    WHEN NEW.type IN ('request_accepted','request_cancelled','request_completed',
                      'large_vehicle_price_offer','worker_service_price_offer',
                      'request_staffing_resumed') THEN 'customer'
    WHEN NEW.data ? 'app_variant' THEN NEW.data->>'app_variant'
    WHEN NEW.type = 'company_announcement'
      AND NEW.data->>'target' IN ('worker','driver','large_driver') THEN NEW.data->>'target'
    WHEN NEW.type = 'broadcast'
      AND NEW.data->>'target' = 'workers' THEN 'worker'
    WHEN NEW.type = 'broadcast'
      AND NEW.data->>'target' = 'drivers' THEN 'driver'
    WHEN NEW.type = 'broadcast'
      AND NEW.data->>'target' = 'large_drivers' THEN 'large_driver'
    WHEN NEW.type = 'broadcast'
      AND NEW.data->>'target' = 'customers' THEN 'customer'
    ELSE NULL
  END;$old$;

  v_new := $new$v_target_variant := CASE
    WHEN NEW.data ? 'app_variant' THEN NEW.data->>'app_variant'
    WHEN NEW.type = 'ride_offer' THEN 'large_driver'
    WHEN NEW.type IN ('request_accepted','request_completed','large_vehicle_price_offer',
                      'large_vehicle_searching','worker_service_price_offer',
                      'provider_released','coupon_received') THEN 'customer'
    WHEN NEW.type IN ('taxi_high_demand','driver_rank_up','driver_rank_progress') THEN 'driver'
    WHEN NEW.type = 'provider_approved'
      AND NEW.data->>'provider_type' IN ('driver','large_driver','worker') THEN NEW.data->>'provider_type'
    WHEN NEW.type = 'large_vehicle_offer_accepted' THEN 'large_driver'
    WHEN NEW.type IN ('service_offer','worker_service_offer_accepted') THEN 'worker'
    WHEN NEW.type IN ('request_cancelled','urgent_request')
      AND (NEW.data->>'request_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN (
        SELECT CASE
          WHEN sr.customer_id = NEW.user_id THEN 'customer'
          WHEN sr.provider_id = NEW.user_id
            OR EXISTS (
              SELECT 1 FROM public.service_request_providers sp
              WHERE sp.request_id = sr.id AND sp.provider_id = NEW.user_id
            ) THEN sr.provider_role
          ELSE NULL
        END
        FROM public.service_requests sr
        WHERE sr.id = (NEW.data->>'request_id')::uuid
      )
    WHEN NEW.type = 'company_announcement'
      AND NEW.data->>'target' IN ('worker','driver','large_driver') THEN NEW.data->>'target'
    WHEN NEW.type = 'broadcast'
      AND NEW.data->>'target' = 'workers' THEN 'worker'
    WHEN NEW.type = 'broadcast'
      AND NEW.data->>'target' = 'drivers' THEN 'driver'
    WHEN NEW.type = 'broadcast'
      AND NEW.data->>'target' = 'large_drivers' THEN 'large_driver'
    WHEN NEW.type = 'broadcast'
      AND NEW.data->>'target' = 'customers' THEN 'customer'
    ELSE NULL
  END;$new$;

  v_definition := pg_get_functiondef('public.enqueue_notification_push()'::regprocedure);
  IF position(v_old IN v_definition) > 0 THEN
    v_definition := replace(v_definition, v_old, v_new);
    EXECUTE v_definition;
  ELSIF position(v_new IN v_definition) = 0 THEN
    RAISE EXCEPTION 'notification app variant routing CASE was not found';
  END IF;

  v_old := $old$jsonb_build_object('mission_id',v_id,'target_count',p_target_count,'reward_amount_iqd',p_reward_amount_iqd,'ends_at',now()+make_interval(hours=>p_duration_hours))$old$;
  v_new := $new$jsonb_build_object('mission_id',v_id,'target_count',p_target_count,'reward_amount_iqd',p_reward_amount_iqd,'app_variant',p_provider_type,'ends_at',now()+make_interval(hours=>p_duration_hours))$new$;
  v_definition := pg_get_functiondef('public.admin_create_provider_mission(text,text,text,text,text[],text,integer,bigint,integer,numeric)'::regprocedure);
  IF position(v_old IN v_definition) > 0 THEN
    v_definition := replace(v_definition, v_old, v_new);
    EXECUTE v_definition;
  ELSIF position(v_new IN v_definition) = 0 THEN
    RAISE EXCEPTION 'admin_create_provider_mission target app variant was not found';
  END IF;

  v_old := $old$jsonb_build_object('mission_id',v_m.id,'amount_iqd',v_m.reward_amount_iqd)$old$;
  v_new := $new$jsonb_build_object('mission_id',v_m.id,'amount_iqd',v_m.reward_amount_iqd,'app_variant',v_m.provider_type)$new$;
  v_definition := pg_get_functiondef('public.admin_decide_provider_mission_rewards(uuid[],text,text)'::regprocedure);
  IF position(v_old IN v_definition) > 0 THEN
    v_definition := replace(v_definition, v_old, v_new);
  ELSIF position(v_new IN v_definition) = 0 THEN
    RAISE EXCEPTION 'admin_decide_provider_mission_rewards approval target was not found';
  END IF;

  v_old := $old$jsonb_build_object('mission_id',v_m.id)$old$;
  v_new := $new$jsonb_build_object('mission_id',v_m.id,'app_variant',v_m.provider_type)$new$;
  v_definition := pg_get_functiondef('public.admin_decide_provider_mission_rewards(uuid[],text,text)'::regprocedure);
  IF position(v_old IN v_definition) > 0 THEN
    v_definition := replace(v_definition, v_old, v_new);
    EXECUTE v_definition;
  ELSIF position(v_new IN v_definition) = 0 THEN
    RAISE EXCEPTION 'admin_decide_provider_mission_rewards rejection target was not found';
  END IF;
END;
$migration$;
