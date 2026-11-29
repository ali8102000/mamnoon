-- Restrict pg_net to trusted database roles.
-- Scheduled pg_cron jobs and the push outbox worker execute as postgres;
-- Supabase's extension owner and functions admin retain access for extension internals.
REVOKE USAGE ON SCHEMA net FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA net TO postgres, supabase_admin, supabase_functions_admin, service_role;

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA net FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA net TO postgres, supabase_admin, supabase_functions_admin, service_role;
