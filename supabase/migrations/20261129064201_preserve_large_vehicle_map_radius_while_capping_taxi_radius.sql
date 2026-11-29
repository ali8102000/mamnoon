CREATE OR REPLACE FUNCTION public.find_nearby_provider_map_pins(
  _lat numeric, _lng numeric, _type text, _category text DEFAULT NULL::text,
  _service_id uuid DEFAULT NULL::uuid, _radius_km numeric DEFAULT 5, _limit integer DEFAULT 30
)
RETURNS TABLE(pin_id text, lat numeric, lng numeric, heading numeric, model_type text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
WITH origin AS (
  SELECT extensions.st_setsrid(extensions.st_makepoint(_lng::double precision,_lat::double precision),4326)::extensions.geography point
)
SELECT md5(pp.user_id::text||':'||pp.role),round(pp.lat::numeric,3),round(pp.lng::numeric,3),pp.heading::numeric,
  CASE WHEN pp.role='worker' THEN 'worker' WHEN pp.role='large_driver' THEN COALESCE(np.map_model_type,'large_vehicle')
       ELSE COALESCE(dp.map_model_type,'taxi') END
FROM public.provider_presence_roles pp CROSS JOIN origin o
LEFT JOIN public.driver_profiles dp ON dp.user_id=pp.user_id AND pp.role='driver'
LEFT JOIN public.naqil_profiles np ON np.user_id=pp.user_id AND pp.role='large_driver'
WHERE auth.uid() IS NOT NULL
  AND _lat BETWEEN -90 AND 90 AND _lng BETWEEN -180 AND 180
  AND _type IN ('taxi','service')
  AND pp.status='online' AND pp.updated_at>now()-interval '5 minutes'
  AND extensions.st_dwithin(pp.location,o.point,
    (LEAST(GREATEST(COALESCE(_radius_km,5),0.1),CASE WHEN _type='taxi' AND _category IS DISTINCT FROM 'large' THEN 5 ELSE 25 END)*1000*1.01)+5)
  AND (
    (_type='taxi' AND _category='large' AND pp.role='large_driver' AND np.available AND np.status='approved'
      AND np.vehicle_category='large'::public.vehicle_category AND (np.suspended_until IS NULL OR np.suspended_until<=now()))
    OR
    (_type='taxi' AND _category IS DISTINCT FROM 'large' AND pp.role='driver' AND dp.available AND dp.status='approved'
      AND dp.vehicle_category IN ('economy','premium','luxury') AND (dp.suspended_until IS NULL OR dp.suspended_until<=now())
      AND (_category IS NULL OR dp.vehicle_category::text=_category))
    OR
    (_type='service' AND pp.role='worker' AND EXISTS(
      SELECT 1 FROM public.worker_profiles wp WHERE wp.user_id=pp.user_id AND wp.available AND wp.status='approved'
        AND (wp.suspended_until IS NULL OR wp.suspended_until<=now())
        AND (_service_id IS NULL OR EXISTS(SELECT 1 FROM public.worker_services ws WHERE ws.worker_id=wp.user_id AND ws.service_id=_service_id))))
  )
  AND 6371*acos(least(1.0,greatest(-1.0,
    cos(radians(_lat::double precision))*cos(radians(pp.lat))*cos(radians(pp.lng)-radians(_lng::double precision))
    +sin(radians(_lat::double precision))*sin(radians(pp.lat))
  )))<=LEAST(GREATEST(COALESCE(_radius_km,5),0.1),CASE WHEN _type='taxi' AND _category IS DISTINCT FROM 'large' THEN 5 ELSE 25 END)
ORDER BY pp.updated_at DESC LIMIT LEAST(GREATEST(COALESCE(_limit,30),1),30);
$function$;

CREATE OR REPLACE FUNCTION public.find_nearby_provider_pins(
  _lat numeric, _lng numeric, _type text, _category text DEFAULT NULL::text,
  _service_id uuid DEFAULT NULL::uuid, _radius_km numeric DEFAULT 5, _limit integer DEFAULT 30
)
RETURNS TABLE(pin_id text, lat numeric, lng numeric, heading numeric)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
WITH origin AS (
  SELECT extensions.st_setsrid(extensions.st_makepoint(_lng::double precision,_lat::double precision),4326)::extensions.geography point
)
SELECT md5(pp.user_id::text||':'||pp.role),round(pp.lat::numeric,3),round(pp.lng::numeric,3),pp.heading::numeric
FROM public.provider_presence_roles pp CROSS JOIN origin o
WHERE auth.uid() IS NOT NULL
  AND _lat BETWEEN -90 AND 90 AND _lng BETWEEN -180 AND 180
  AND _type IN ('taxi','service')
  AND pp.status='online' AND pp.updated_at>now()-interval '5 minutes'
  AND extensions.st_dwithin(pp.location,o.point,
    (LEAST(GREATEST(COALESCE(_radius_km,5),0.1),CASE WHEN _type='taxi' AND _category IS DISTINCT FROM 'large' THEN 5 ELSE 25 END)*1000*1.01)+5)
  AND (
    (_type='taxi' AND _category='large' AND pp.role='large_driver'
      AND EXISTS(SELECT 1 FROM public.naqil_profiles p WHERE p.user_id=pp.user_id AND p.available AND p.status='approved'
        AND p.vehicle_category='large'::public.vehicle_category AND (p.suspended_until IS NULL OR p.suspended_until<=now())))
    OR
    (_type='taxi' AND _category IS DISTINCT FROM 'large' AND pp.role='driver'
      AND EXISTS(SELECT 1 FROM public.driver_profiles p WHERE p.user_id=pp.user_id AND p.available AND p.status='approved'
        AND p.vehicle_category IN ('economy','premium','luxury') AND (p.suspended_until IS NULL OR p.suspended_until<=now())
        AND (_category IS NULL OR p.vehicle_category::text=_category)))
    OR
    (_type='service' AND pp.role='worker'
      AND EXISTS(SELECT 1 FROM public.worker_profiles p WHERE p.user_id=pp.user_id AND p.available AND p.status='approved'
        AND (p.suspended_until IS NULL OR p.suspended_until<=now())
        AND (_service_id IS NULL OR EXISTS(SELECT 1 FROM public.worker_services ws WHERE ws.worker_id=pp.user_id AND ws.service_id=_service_id))))
  )
  AND 6371*acos(least(1.0,greatest(-1.0,
    cos(radians(_lat::double precision))*cos(radians(pp.lat))*cos(radians(pp.lng)-radians(_lng::double precision))
    +sin(radians(_lat::double precision))*sin(radians(pp.lat))
  )))<=LEAST(GREATEST(COALESCE(_radius_km,5),0.1),CASE WHEN _type='taxi' AND _category IS DISTINCT FROM 'large' THEN 5 ELSE 25 END)
ORDER BY pp.updated_at DESC LIMIT LEAST(GREATEST(COALESCE(_limit,30),1),30);
$function$;
