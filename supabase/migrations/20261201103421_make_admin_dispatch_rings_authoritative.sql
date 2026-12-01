-- The administrator's regional dispatch rings are the authoritative
-- distance limit for dispatch and offer recovery. The legacy provider
-- service_radius_km default (25 km) is not exposed as a provider setting and
-- must not silently truncate admin-configured rings (up to 55 km).
DO $migration$
DECLARE
  v_def text;
  v_updated text;
  v_anchor text;
BEGIN
  SELECT pg_get_functiondef(
    'public.find_nearby_drivers(numeric,numeric,text,numeric,integer)'::regprocedure
  ) INTO v_def;
  v_anchor := '    AND (_category <> ''large'' OR r.distance_km <= COALESCE(r.service_radius_km, 25))';
  IF position(v_anchor in v_def) = 0 THEN
    RAISE EXCEPTION 'find_nearby_drivers personal-radius anchor missing';
  END IF;
  v_updated := replace(v_def, v_anchor, '');
  EXECUTE v_updated;

  SELECT pg_get_functiondef('public.advance_service_dispatch(uuid)'::regprocedure)
    INTO v_def;
  v_anchor := 'LEAST(COALESCE(wp.service_radius_km, 25), 55) AS effective_radius_km';
  IF position(v_anchor in v_def) = 0 THEN
    RAISE EXCEPTION 'advance_service_dispatch radius projection anchor missing';
  END IF;
  v_updated := replace(v_def, v_anchor, '55::numeric AS effective_radius_km');
  v_anchor := '      AND c.distance_km <= c.effective_radius_km';
  IF position(v_anchor in v_updated) = 0 THEN
    RAISE EXCEPTION 'advance_service_dispatch radius filter anchor missing';
  END IF;
  v_updated := replace(v_updated, v_anchor, '');
  EXECUTE v_updated;

  SELECT pg_get_functiondef('public.recover_available_provider_offers(text)'::regprocedure)
    INTO v_def;
  v_anchor := '        least(coalesce(wp.service_radius_km, 25), 55)';
  IF position(v_anchor in v_def) = 0 THEN
    RAISE EXCEPTION 'recover_available_provider_offers worker radius anchor missing';
  END IF;
  v_updated := replace(v_def, v_anchor, '        55::numeric');
  EXECUTE v_updated;
END
$migration$;
