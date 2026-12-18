create table if not exists public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid null references auth.users(id) on delete set null,
  contact_email text null,
  contact_phone text null,
  account_name text null,
  request_note text null,
  source text not null default 'web' check (source in ('app','web')),
  status text not null default 'pending_verification'
    check (status in ('pending_verification','under_review','approved','rejected','completed')),
  verified_at timestamptz null,
  reviewed_by uuid null references public.profiles(id) on delete set null,
  reviewed_at timestamptz null,
  admin_note text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint account_deletion_contact_required check (
    nullif(trim(coalesce(contact_email,'')), '') is not null
    or nullif(trim(coalesce(contact_phone,'')), '') is not null
  )
);

create index if not exists account_deletion_requests_status_created_idx
  on public.account_deletion_requests(status, created_at desc);
create index if not exists account_deletion_requests_user_created_idx
  on public.account_deletion_requests(user_id, created_at desc);
create index if not exists idx_account_deletion_requests_reviewed_by
  on public.account_deletion_requests(reviewed_by);

alter table public.account_deletion_requests enable row level security;

drop policy if exists "Super admins can review account deletion requests"
  on public.account_deletion_requests;
create policy "Super admins can review account deletion requests"
  on public.account_deletion_requests
  for all
  to authenticated
  using (public.is_super_admin(auth.uid()) is true)
  with check (public.is_super_admin(auth.uid()) is true);

comment on table public.account_deletion_requests is
  'Account deletion requests. Requests are reviewed and identity-verified before any account/data deletion; financial and legal records are not automatically deleted.';
