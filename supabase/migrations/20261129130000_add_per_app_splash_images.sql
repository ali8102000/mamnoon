alter table public.company_settings
  add column if not exists company_splash_customer_url text,
  add column if not exists company_splash_captain_url text,
  add column if not exists company_splash_usta_url text,
  add column if not exists company_splash_naqil_url text;

-- Keep the existing shared splash artwork as a backwards-compatible fallback.
