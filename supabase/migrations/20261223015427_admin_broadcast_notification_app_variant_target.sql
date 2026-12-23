-- Preserve the selected audience on admin broadcasts so push delivery can
-- route driver, large-driver, worker, and customer notices to the matching app.
DO $migration$
DECLARE
  v_definition text;
  v_old text := 'INSERT INTO public.notifications(user_id,type,title,body)
  SELECT p.id,''broadcast'',trim(p_title),trim(p_body)';
  v_new text := 'INSERT INTO public.notifications(user_id,type,title,body,data)
  SELECT p.id,''broadcast'',trim(p_title),trim(p_body),jsonb_build_object(''target'',p_target)';
BEGIN
  v_definition := pg_get_functiondef('public.admin_broadcast_notification(text,text,text,uuid)'::regprocedure);

  IF position(v_old IN v_definition) > 0 THEN
    v_definition := replace(v_definition, v_old, v_new);
    EXECUTE v_definition;
  ELSIF position(v_new IN v_definition) = 0 THEN
    RAISE EXCEPTION 'admin_broadcast_notification target metadata insertion point was not found';
  END IF;
END;
$migration$;
