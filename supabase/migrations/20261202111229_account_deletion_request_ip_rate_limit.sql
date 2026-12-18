alter table public.account_deletion_requests
  add column if not exists request_ip_hash text;

create index if not exists account_deletion_requests_ip_created_idx
  on public.account_deletion_requests(request_ip_hash, created_at desc)
  where request_ip_hash is not null;
