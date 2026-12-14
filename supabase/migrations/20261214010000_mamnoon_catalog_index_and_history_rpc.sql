-- Query-path indexes for the public catalogue and active conversation lookups.
-- Existing category, cart, provider-team, message, and request-history indexes were
-- reviewed first; only the missing composite access paths are added here.

CREATE INDEX IF NOT EXISTS idx_partner_business_profiles_public_vertical_name
  ON public.partner_business_profiles (partner_type, business_vertical, business_name)
  WHERE is_published = true;


-- One bounded, RLS-respecting history query for customer, primary provider and team provider.
CREATE OR REPLACE FUNCTION public.get_my_request_history(
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  request_code text,
  type public.request_type,
  status public.request_status,
  price_estimate numeric,
  pickup_text text,
  dest_text text,
  created_at timestamptz,
  attachment_path text,
  customer_id uuid,
  provider_id uuid,
  cancelled_by uuid,
  cancellation_reason text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $function$
  SELECT
    sr.id, sr.request_code, sr.type, sr.status, sr.price_estimate,
    sr.pickup_text, sr.dest_text, sr.created_at, sr.attachment_path,
    sr.customer_id, sr.provider_id, sr.cancelled_by, sr.cancellation_reason
  FROM public.service_requests AS sr
  WHERE sr.customer_id = (SELECT auth.uid())
     OR sr.provider_id = (SELECT auth.uid())
     OR EXISTS (
       SELECT 1
       FROM public.service_request_providers AS srp
       WHERE srp.request_id = sr.id
         AND srp.provider_id = (SELECT auth.uid())
     )
  ORDER BY sr.created_at DESC, sr.id DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
$function$;

REVOKE ALL ON FUNCTION public.get_my_request_history(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_request_history(integer, integer) TO authenticated;

-- Ordered provider catalog management and support ticket pagination.
CREATE INDEX IF NOT EXISTS idx_partner_catalog_business_item_order
  ON public.partner_catalog_items (business_profile_id, item_type, sort_order, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_tickets_user_created
  ON public.support_tickets (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_tickets_created
  ON public.support_tickets (created_at DESC);

-- Admin review queues are ordered newest-first without a status filter.
CREATE INDEX IF NOT EXISTS idx_partner_applications_created
  ON public.partner_applications (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_app_campaign_entries_created
  ON public.app_campaign_entries (created_at DESC);

-- Admin moderation and messaging queues are ordered newest-first.
CREATE INDEX IF NOT EXISTS idx_friends_created_at
  ON public.friends (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_friend_requests_created_at
  ON public.friend_requests (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_chats_updated_at
  ON public.chats (updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_messages_created_at
  ON public.messages (created_at DESC);

-- Paginated friend list for the customer app.
CREATE OR REPLACE FUNCTION public.list_my_friends_page(
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  full_name text,
  phone text,
  total_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  RETURN QUERY
  WITH friend_rows AS (
    SELECT p.id, p.full_name, p.phone
    FROM public.friends f
    JOIN public.profiles p ON p.id = f.friend_id
    WHERE f.user_id = v_user_id
    ORDER BY p.full_name
  )
  SELECT friend_rows.id, friend_rows.full_name, friend_rows.phone,
         count(*) OVER () AS total_count
  FROM friend_rows
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 20), 20))
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
END;
$$;

REVOKE ALL ON FUNCTION public.list_my_friends_page(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_friends_page(integer, integer) TO authenticated;
