-- Performance indexes derived from the mobile/web query audit.
-- All indexes are additive and idempotent. Existing primary-key, unique,
-- foreign-key, and equivalent single-column indexes are intentionally omitted.

-- Provider offer polling filters by provider, offer state, and expiry.
CREATE INDEX IF NOT EXISTS idx_request_offers_provider_status_expiry
  ON public.request_offers (provider_id, status, expires_at DESC);

-- Provider dashboards and active-request guards filter by provider and state,
-- then read the newest request first.
CREATE INDEX IF NOT EXISTS idx_service_requests_provider_status_created
  ON public.service_requests (provider_id, status, created_at DESC);

-- Customer/provider history and active-request views commonly combine owner
-- and status filters before sorting by newest first.
CREATE INDEX IF NOT EXISTS idx_service_requests_customer_status_created
  ON public.service_requests (customer_id, status, created_at DESC);

-- Earnings queries filter by owner and transaction type, then use a date range
-- and newest-first ordering.
CREATE INDEX IF NOT EXISTS idx_transactions_user_type_created
  ON public.transactions (user_id, type, created_at DESC);
