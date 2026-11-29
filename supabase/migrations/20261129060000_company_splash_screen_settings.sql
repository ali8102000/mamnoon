alter table public.company_settings
  add column if not exists company_splash_screen_url text,
  add column if not exists company_splash_screen_targets text[] not null
    default array['customer','worker','driver','large_driver']::text[];

-- Preserve the currently configured opening artwork as the initial full-screen splash.
update public.company_settings
set company_splash_screen_url = company_welcome_visual_url
where company_splash_screen_url is null
  and company_welcome_visual_url is not null;

grant select (company_splash_screen_url, company_splash_screen_targets)
  on public.company_settings to anon, authenticated;
