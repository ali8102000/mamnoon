drop policy if exists "Super admins can review account deletion requests"
  on public.account_deletion_requests;

create policy "Super admins can review account deletion requests"
  on public.account_deletion_requests
  for all
  to authenticated
  using (public.is_super_admin((select auth.uid())) is true)
  with check (public.is_super_admin((select auth.uid())) is true);
