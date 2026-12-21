-- Deduplicate retries of the same customer taxi submission.
-- A new intentional request must use a new client_request_key.
ALTER TABLE public.service_requests
  ADD COLUMN IF NOT EXISTS client_request_key uuid,
  ADD COLUMN IF NOT EXISTS client_request_hash text;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'service_requests_client_request_hash_pair'
      AND conrelid = 'public.service_requests'::regclass
  ) THEN
    ALTER TABLE public.service_requests
      ADD CONSTRAINT service_requests_client_request_hash_pair
      CHECK (
        (client_request_key IS NULL AND client_request_hash IS NULL)
        OR
        (client_request_key IS NOT NULL AND client_request_hash IS NOT NULL AND client_request_hash ~ '^[0-9a-f]{64}
      ) NOT VALID;
  END IF;
END
$migration$;

ALTER TABLE public.service_requests
  VALIDATE CONSTRAINT service_requests_client_request_hash_pair;

CREATE UNIQUE INDEX IF NOT EXISTS uq_service_requests_customer_client_request_key
  ON public.service_requests (customer_id, client_request_key)
  WHERE client_request_key IS NOT NULL;

COMMENT ON COLUMN public.service_requests.client_request_key IS
  'Client-generated UUID v4 reused only for retries of the same taxi request intent.';
COMMENT ON COLUMN public.service_requests.client_request_hash IS
  'SHA-256 of normalized taxi request payload; prevents reusing one key for changed request data.';
)
      ) NOT VALID;
  END IF;
END
$migration$;

ALTER TABLE public.service_requests
  VALIDATE CONSTRAINT service_requests_client_request_hash_pair;

CREATE UNIQUE INDEX IF NOT EXISTS uq_service_requests_customer_client_request_key
  ON public.service_requests (customer_id, client_request_key)
  WHERE client_request_key IS NOT NULL;

COMMENT ON COLUMN public.service_requests.client_request_key IS
  'Client-generated UUID v4 reused only for retries of the same taxi request intent.';
COMMENT ON COLUMN public.service_requests.client_request_hash IS
  'SHA-256 of normalized taxi request payload; prevents reusing one key for changed request data.';
