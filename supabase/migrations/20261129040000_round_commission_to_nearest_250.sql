-- Round assessed Mamnoon commission to the nearest 250 IQD.
-- Keeps the configured commission rate and fee override calculations unchanged.
DO $do$
DECLARE
  v_definition text;
  v_updated text;
BEGIN
  SELECT pg_get_functiondef(
    'public.charge_mamnoon_commission_on_accept(uuid,uuid,bigint)'::regprocedure
  ) INTO v_definition;

  v_updated := regexp_replace(
    v_definition,
    'v_commission := round\(\s*(v_base::numeric \* v_rate / 100 \* v_charge_percent / 100)\s*\)::bigint;',
    'v_commission := round((\1) / 250)::bigint * 250;',
    'n'
  );

  IF v_updated = v_definition THEN
    RAISE EXCEPTION 'Expected commission formula not found; no change applied';
  END IF;

  EXECUTE v_updated;
END
$do$;
