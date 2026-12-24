-- Read-only preflight for 20261224010000_taxi_request_idempotency.
-- Run before applying the migration. This script does not modify the database.
select
  c.column_name,
  c.data_type,
  c.is_nullable
from information_schema.columns c
where c.table_schema = 'public'
  and c.table_name = 'service_requests'
  and c.column_name in ('customer_id', 'client_request_key', 'client_request_hash')
order by c.column_name;

select
  count(*)::bigint as total_requests,
  count(*) filter (where customer_id is null)::bigint as null_customer_ids
from public.service_requests;

select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'service_requests'
  and indexname = 'uq_service_requests_customer_client_request_key';

select
  conname,
  pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.service_requests'::regclass
  and conname = 'service_requests_client_request_hash_pair';

select
  version,
  name
from supabase_migrations.schema_migrations
order by version desc
limit 10;