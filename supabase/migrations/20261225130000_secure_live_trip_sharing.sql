-- Secure, revocable public links for live trip snapshots.
CREATE TABLE IF NOT EXISTS public.trip_share_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.service_requests(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  last_accessed_at timestamptz,
  rate_window_started_at timestamptz NOT NULL DEFAULT now(),
  rate_window_count integer NOT NULL DEFAULT 0 CHECK (rate_window_count >= 0),
  CONSTRAINT trip_share_expiry_after_creation CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS trip_share_links_request_active_idx
  ON public.trip_share_links (request_id, expires_at DESC)
  WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS trip_share_links_expiry_idx
  ON public.trip_share_links (expires_at)
  WHERE revoked_at IS NULL;

ALTER TABLE public.trip_share_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trip_share_links FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.trip_share_links TO service_role;

CREATE OR REPLACE FUNCTION public.create_trip_share_link(
  p_request_id uuid,
  p_created_by uuid,
  p_token_hash text,
  p_expires_at timestamptz
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_request public.service_requests%ROWTYPE;
BEGIN
  IF p_created_by IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$'
     OR p_expires_at <= now() OR p_expires_at > now() + interval '8 hours' THEN
    RAISE EXCEPTION 'invalid_trip_share_parameters';
  END IF;

  SELECT * INTO v_request
  FROM public.service_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND OR v_request.status NOT IN ('accepted', 'in_progress')
     OR (p_created_by IS DISTINCT FROM v_request.customer_id AND p_created_by IS DISTINCT FROM v_request.provider_id) THEN
    RAISE EXCEPTION 'trip_share_not_allowed';
  END IF;

  UPDATE public.trip_share_links
  SET revoked_at = now()
  WHERE request_id = p_request_id AND revoked_at IS NULL;

  INSERT INTO public.trip_share_links(request_id, created_by, token_hash, expires_at)
  VALUES (p_request_id, p_created_by, p_token_hash, p_expires_at);

  RETURN p_expires_at;
END;
$function$;

CREATE OR REPLACE FUNCTION public.revoke_trip_share_link(
  p_request_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_customer uuid;
  v_provider uuid;
BEGIN
  SELECT customer_id, provider_id INTO v_customer, v_provider
  FROM public.service_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND OR p_user_id IS NULL OR (p_user_id IS DISTINCT FROM v_customer AND p_user_id IS DISTINCT FROM v_provider) THEN
    RAISE EXCEPTION 'trip_share_not_allowed';
  END IF;

  UPDATE public.trip_share_links
  SET revoked_at = now()
  WHERE request_id = p_request_id AND revoked_at IS NULL;

  RETURN FOUND;
END;
$function$;

CREATE OR REPLACE FUNCTION public.read_trip_share_snapshot(p_token_hash text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_link public.trip_share_links%ROWTYPE;
  v_request public.service_requests%ROWTYPE;
  v_location jsonb;
BEGIN
  IF p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'share_link_unavailable';
  END IF;

  SELECT * INTO v_link
  FROM public.trip_share_links
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND OR v_link.revoked_at IS NOT NULL OR v_link.expires_at <= now() THEN
    RAISE EXCEPTION 'share_link_unavailable';
  END IF;

  IF v_link.rate_window_started_at <= now() - interval '1 minute' THEN
    UPDATE public.trip_share_links
    SET rate_window_started_at = now(), rate_window_count = 1, last_accessed_at = now()
    WHERE id = v_link.id;
  ELSIF v_link.rate_window_count >= 60 THEN
    RAISE EXCEPTION 'share_rate_limited';
  ELSE
    UPDATE public.trip_share_links
    SET rate_window_count = rate_window_count + 1, last_accessed_at = now()
    WHERE id = v_link.id;
  END IF;

  SELECT * INTO v_request
  FROM public.service_requests
  WHERE id = v_link.request_id;

  IF NOT FOUND OR v_request.status NOT IN ('accepted', 'in_progress') THEN
    UPDATE public.trip_share_links SET revoked_at = now() WHERE id = v_link.id;
    RAISE EXCEPTION 'share_link_unavailable';
  END IF;

  SELECT jsonb_build_object(
    'latitude', ll.lat,
    'longitude', ll.lng,
    'heading', ll.heading,
    'updated_at', ll.updated_at
  )
  INTO v_location
  FROM public.live_locations ll
  WHERE ll.request_id = v_request.id
    AND ll.user_id = v_request.provider_id
    AND ll.role = 'provider'
    AND ll.provider_role IS NOT DISTINCT FROM v_request.provider_role
  ORDER BY ll.updated_at DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'status', v_request.status::text,
    'pickup_label', CASE WHEN v_request.pickup_text IS NULL THEN NULL ELSE regexp_replace(v_request.pickup_text, '[0-9٠-٩+() -]{8,}', '[رقم مخفي]', 'g') END,
    'destination_label', CASE WHEN v_request.dest_text IS NULL THEN NULL ELSE regexp_replace(v_request.dest_text, '[0-9٠-٩+() -]{8,}', '[رقم مخفي]', 'g') END,
    'provider_location', v_location,
    'expires_at', v_link.expires_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.revoke_trip_share_links_on_terminal_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF NEW.status IN ('completed', 'cancelled') AND OLD.status IS DISTINCT FROM NEW.status THEN
    UPDATE public.trip_share_links
    SET revoked_at = COALESCE(revoked_at, now())
    WHERE request_id = NEW.id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_revoke_trip_share_links_on_terminal_status ON public.service_requests;
CREATE TRIGGER trg_revoke_trip_share_links_on_terminal_status
AFTER UPDATE OF status ON public.service_requests
FOR EACH ROW
EXECUTE FUNCTION public.revoke_trip_share_links_on_terminal_status();

REVOKE ALL ON FUNCTION public.create_trip_share_link(uuid, uuid, text, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.revoke_trip_share_link(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.read_trip_share_snapshot(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.revoke_trip_share_links_on_terminal_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_trip_share_link(uuid, uuid, text, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.revoke_trip_share_link(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.read_trip_share_snapshot(text) TO service_role;
