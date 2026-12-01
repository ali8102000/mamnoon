-- Let provider discovery reach the outer radius configured by the administrator.
-- Dispatch still applies the selected governorate/service ring and the large
-- provider's own service_radius_km preference as an additional upper bound.
DO $migration$
DECLARE
  v_def text;
  v_updated text;
  v_anchor text := 'CASE WHEN _category = ''large'' THEN 25 ELSE 5 END';
BEGIN
  SELECT pg_get_functiondef(
    'public.find_nearby_drivers(numeric,numeric,text,numeric,integer)'::regprocedure
  ) INTO v_def;

  IF length(v_def) - length(replace(v_def, v_anchor, '')) <> length(v_anchor) * 2 THEN
    RAISE EXCEPTION 'find_nearby_drivers radius cap anchors changed; refusing unsafe replacement';
  END IF;

  v_updated := replace(v_def, v_anchor, '55');
  IF v_updated = v_def THEN
    RAISE EXCEPTION 'find_nearby_drivers radius cap update made no change';
  END IF;

  EXECUTE v_updated;
END
$migration$;
