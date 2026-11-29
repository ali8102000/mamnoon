-- Tighten authenticated provider discovery and isolate pg_net from client roles.
CREATE OR REPLACE FUNCTION public.find_nearby_drivers(
  _lat numeric,
  _lng numeric,
  _category text,
  _radius_km numeric DEFAULT 5,
  _limit integer DEFAULT 10
)
RETURNS TABLE(user_id uuid, distance_km numeric, rating_avg numeric)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_radius_km numeric;
  v_limit integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF _lat IS NULL OR _lng IS NULL OR _lat < -90 OR _lat > 90 OR _lng < -180 OR _lng > 180 THEN
    RAISE EXCEPTION 'Invalid coordinates' USING ERRCODE = '22023';
  END IF;
  IF _category NOT IN ('economy', 'premium', 'luxury', 'large') THEN
    RAISE EXCEPTION 'Unsupported provider category' USING ERRCODE = '22023';
  END IF;
  v_radius_km := LEAST(
    GREATEST(COALESCE(_radius_km, CASE WHEN _category = 'large' THEN 25 ELSE 5 END), 0.1),
    CASE WHEN _category = 'large' THEN 25 ELSE 5 END
  );
  v_limit := LEAST(GREATEST(COALESCE(_limit, 10), 1), 50);
  RETURN QUERY
  WITH origin AS (
    SELECT extensions.st_setsrid(extensions.st_makepoint(_lng::double precision, _lat::double precision), 4326)::extensions.geography AS point
  ),
  eligible AS (
    SELECT p.user_id, p.rating_avg, p.service_radius_km, pp.lat, pp.lng, pp.updated_at, 'driver'::text AS role
    FROM public.driver_profiles p
    JOIN public.provider_presence_roles pp ON pp.user_id = p.user_id AND pp.role = 'driver'
    WHERE _category IN ('economy', 'premium', 'luxury')
      AND p.available = true AND p.status = 'approved'
      AND p.vehicle_category IN ('economy', 'premium', 'luxury')
      AND (p.suspended_until IS NULL OR p.suspended_until <= now())
      AND CASE p.vehicle_category::text WHEN 'economy' THEN 1 WHEN 'premium' THEN 2 WHEN 'luxury' THEN 3 ELSE 0 END
          >= CASE _category WHEN 'economy' THEN 1 WHEN 'premium' THEN 2 WHEN 'luxury' THEN 3 ELSE 99 END
      AND pp.status = 'online' AND pp.updated_at > now() - interval '5 minutes'
    UNION ALL
    SELECT p.user_id, p.rating_avg, p.service_radius_km, pp.lat, pp.lng, pp.updated_at, 'large_driver'::text
    FROM public.naqil_profiles p
    JOIN public.provider_presence_roles pp ON pp.user_id = p.user_id AND pp.role = 'large_driver'
    WHERE _category = 'large'
      AND p.available = true AND p.status = 'approved'
      AND p.vehicle_category = 'large'::public.vehicle_category
      AND (p.suspended_until IS NULL OR p.suspended_until <= now())
      AND pp.status = 'online' AND pp.updated_at > now() - interval '5 minutes'
  ),
  ranked AS (
    SELECT e.user_id, e.rating_avg, e.role, e.service_radius_km,
      (6371 * acos(least(1.0, greatest(-1.0,
        cos(radians(_lat::double precision)) * cos(radians(e.lat)) * cos(radians(e.lng) - radians(_lng::double precision))
        + sin(radians(_lat::double precision)) * sin(radians(e.lat))
      ))))::numeric AS distance_km
    FROM eligible e CROSS JOIN origin o
    WHERE extensions.st_dwithin(
      extensions.st_setsrid(extensions.st_makepoint(e.lng, e.lat), 4326)::extensions.geography,
      o.point, (v_radius_km * 1000 * 1.01) + 5
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.service_requests sr
      WHERE sr.provider_id = e.user_id AND sr.provider_role = e.role
        AND sr.status IN ('accepted', 'in_progress')
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks b
      WHERE b.user_id = e.user_id AND (b.expires_at IS NULL OR b.expires_at > now())
    )
  )
  SELECT r.user_id, r.distance_km, r.rating_avg
  FROM ranked r
  WHERE r.distance_km <= v_radius_km
    AND (_category <> 'large' OR r.distance_km <= COALESCE(r.service_radius_km, 25))
  ORDER BY r.distance_km ASC, r.rating_avg DESC NULLS LAST
  LIMIT v_limit;
END;
$function$;

-- Client revocation is attempted here; pg_net is managed by Supabase and
-- its extension-owned grants must be verified separately after deployment.
REVOKE ALL ON SCHEMA net FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA net FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA net FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA net TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA net TO service_role;
