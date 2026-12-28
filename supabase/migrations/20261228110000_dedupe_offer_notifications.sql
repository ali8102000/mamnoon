-- Prevent duplicate offer notifications across dispatch rings.
-- Standard driver/worker offers are notified by enqueue_request_offer_push;
-- large-vehicle offers use ride_offer. A single dedupe key per provider/offer
-- prevents repeated alerts when the same offer is re-queued at a wider radius.

CREATE TABLE IF NOT EXISTS public.notification_offer_dedupe (
  provider_id uuid NOT NULL,
  offer_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider_id, offer_id)
);

ALTER TABLE public.notification_offer_dedupe ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_offer_dedupe FROM PUBLIC, anon, authenticated;

-- Seed keys from existing notifications so a later dispatch retry does not
-- recreate alerts that were already delivered before this migration.
INSERT INTO public.notification_offer_dedupe(provider_id, offer_id)
SELECT DISTINCT n.user_id, o.id
FROM public.notifications n
JOIN public.request_offers o
  ON o.provider_id = n.user_id
 AND (
   n.data->>'offer_id' = o.id::text
   OR (
     n.type = 'ride_offer'
     AND n.data->>'request_id' = o.request_id::text
   )
 )
WHERE n.type IN ('request_offer', 'ride_offer')
ON CONFLICT (provider_id, offer_id) DO NOTHING;

-- Large-driver notifications were historically emitted twice: the old
-- request_offer trigger and the dedicated ride_offer dispatcher. Keep the
-- dedicated ride_offer row when it exists.
DELETE FROM public.notifications n
USING public.request_offers o
WHERE n.type = 'request_offer'
  AND n.user_id = o.provider_id
  AND n.data->>'offer_id' = o.id::text
  AND o.provider_role::text = 'large_driver'
  AND EXISTS (
    SELECT 1
    FROM public.notifications r
    WHERE r.user_id = n.user_id
      AND r.type = 'ride_offer'
      AND r.data->>'request_id' = o.request_id::text
  );

-- Keep only the latest ride_offer notification per offer.
WITH ranked AS (
  SELECT n.id,
         row_number() OVER (
           PARTITION BY n.user_id, o.id
           ORDER BY n.created_at DESC, n.id DESC
         ) AS rn
  FROM public.notifications n
  JOIN public.request_offers o
    ON o.request_id = (n.data->>'request_id')::uuid
   AND o.provider_id = n.user_id
  WHERE n.type = 'ride_offer'
    AND (n.data->>'request_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
)
DELETE FROM public.notifications n
USING ranked r
WHERE n.id = r.id AND r.rn > 1;

CREATE OR REPLACE FUNCTION public.dedupe_ride_offer_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_request_id uuid;
  v_offer_id uuid;
  v_provider_role text;
  v_claimed integer;
BEGIN
  IF NEW.type <> 'ride_offer' THEN
    RETURN NEW;
  END IF;

  IF (NEW.data->>'request_id') IS NULL
     OR (NEW.data->>'request_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN NEW;
  END IF;

  v_request_id := (NEW.data->>'request_id')::uuid;

  SELECT o.id, o.provider_role::text
  INTO v_offer_id, v_provider_role
  FROM public.request_offers o
  WHERE o.request_id = v_request_id
    AND o.provider_id = NEW.user_id
  LIMIT 1;

  IF v_offer_id IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notification_offer_dedupe(provider_id, offer_id)
  VALUES (NEW.user_id, v_offer_id)
  ON CONFLICT (provider_id, offer_id) DO NOTHING
  RETURNING 1 INTO v_claimed;

  IF v_claimed IS NULL THEN
    RETURN NULL;
  END IF;

  NEW.data := COALESCE(NEW.data, '{}'::jsonb) || jsonb_build_object(
    'offer_id', v_offer_id,
    'app_variant', COALESCE(v_provider_role, CASE WHEN EXISTS (SELECT 1 FROM public.service_requests r WHERE r.id = v_request_id AND r.vehicle_category::text = 'large') THEN 'large_driver' ELSE 'driver' END)
  );
  RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS aaa_dedupe_ride_offer_notification ON public.notifications;
CREATE TRIGGER aaa_dedupe_ride_offer_notification
BEFORE INSERT ON public.notifications
FOR EACH ROW
EXECUTE FUNCTION public.dedupe_ride_offer_notification();

CREATE OR REPLACE FUNCTION public.enqueue_request_offer_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_type text;
  v_pickup text;
  v_title text;
  v_body text;
  v_urgency smallint;
  v_price numeric;
BEGIN
  IF NEW.status <> 'pending' THEN RETURN NEW; END IF;
  -- Large vehicles already get the detailed ride_offer notification.
  IF NEW.provider_role = 'large_driver' THEN RETURN NEW; END IF;

  INSERT INTO public.notification_offer_dedupe(provider_id, offer_id)
  VALUES (NEW.provider_id, NEW.id)
  ON CONFLICT (provider_id, offer_id) DO NOTHING;

  SELECT r.type::text, r.pickup_text, r.urgency_multiplier,
         CASE WHEN r.type::text = 'taxi' AND r.vehicle_category::text <> 'large'
           THEN coalesce(r.customer_payable, r.price_estimate)
           ELSE r.customer_price END
  INTO v_type, v_pickup, v_urgency, v_price
  FROM public.service_requests r WHERE r.id = NEW.request_id;
  IF NOT FOUND THEN RETURN NEW; END IF;

  IF coalesce(v_urgency, 1) > 1 THEN
    v_title := 'طلب عاجل ×' || v_urgency::text;
    v_body := 'الزبون فعّل وضع الاستعجال ورفع الأجر إلى ' ||
      to_char(coalesce(v_price, 0), 'FM999,999,999') || ' د.ع. افتح ممنون لقبول الطلب.';
  ELSIF v_type = 'taxi' THEN
    v_title := 'طلب رحلة جديد';
    v_body := 'وصلتك رحلة جديدة' ||
      CASE WHEN nullif(trim(v_pickup), '') IS NOT NULL
        THEN ' من ' || left(trim(v_pickup), 90) ELSE '' END || '. افتح ممنون للرد.';
  ELSE
    v_title := 'طلب خدمة جديد';
    v_body := 'وصلك طلب خدمة جديد من زبون قريب. افتح ممنون للتفاصيل.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.notifications n
    WHERE n.user_id = NEW.provider_id AND n.type = 'request_offer'
      AND n.data->>'offer_id' = NEW.id::text
  ) THEN
    INSERT INTO public.notifications(user_id, type, title, body, link, data)
    VALUES(NEW.provider_id, 'request_offer', v_title, v_body,
      '/request/' || NEW.request_id::text,
      jsonb_build_object('type','request_offer','request_id',NEW.request_id,
        'offer_id',NEW.id,'urgency_multiplier',coalesce(v_urgency,1)));
  END IF;

  INSERT INTO public.push_delivery_outbox(offer_id, request_id, provider_id, expo_push_token, payload)
  SELECT NEW.id, NEW.request_id, NEW.provider_id, t.expo_push_token,
    CASE
      WHEN lower(coalesce(t.device_platform, '')) = 'android' AND t.overlay_capable THEN
        jsonb_build_object('to',t.expo_push_token,'priority','high','ttl',180,
          'data',jsonb_build_object('type','provider_request_overlay',
            'request_id',NEW.request_id,'offer_id',NEW.id,
            'urgency_multiplier',coalesce(v_urgency,1),'overlay_title',v_title,
            'overlay_body',v_body,'sound_enabled',coalesce(t.sound_enabled,true),
            'vibration_enabled',coalesce(t.vibration_enabled,true),
            'url','/request/'||NEW.request_id::text))
      ELSE
        jsonb_strip_nulls(jsonb_build_object('to',t.expo_push_token,'title',v_title,
          'body',v_body,'sound',CASE WHEN coalesce(t.sound_enabled,true) THEN 'default' ELSE NULL END,
          'priority','high','channelId',CASE
            WHEN coalesce(t.sound_enabled,true) AND coalesce(t.vibration_enabled,true) THEN 'mamnoon_sound_vibrate'
            WHEN coalesce(t.sound_enabled,true) THEN 'mamnoon_sound_only'
            WHEN coalesce(t.vibration_enabled,true) THEN 'mamnoon_vibrate_only'
            ELSE 'mamnoon_silent' END,
          'data',jsonb_build_object('type','request_offer','request_id',NEW.request_id,
            'offer_id',NEW.id,'urgency_multiplier',coalesce(v_urgency,1),
            'url','/request/'||NEW.request_id::text)))
    END
  FROM public.user_push_tokens t
  WHERE t.user_id = NEW.provider_id
    AND t.app_variant = NEW.provider_role
    AND (t.expo_push_token LIKE 'ExpoPushToken[%' OR t.expo_push_token LIKE 'ExponentPushToken[%')
  ON CONFLICT (offer_id, expo_push_token) DO NOTHING;

  PERFORM public.process_mamnoon_push_outbox();
  RETURN NEW;
END;
$function$;
