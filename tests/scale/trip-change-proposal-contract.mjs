import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../../supabase/migrations/20261222150000_secure_trip_change_proposals.sql", import.meta.url),
  "utf8",
);
const required = [
  "CREATE TABLE IF NOT EXISTS public.trip_change_proposals",
  "ENABLE ROW LEVEL SECURITY",
  "CREATE POLICY \"Trip parties read proposals\"",
  "CREATE OR REPLACE FUNCTION public.submit_trip_change_proposal",
  "CREATE OR REPLACE FUNCTION public.respond_trip_change_proposal",
  "CREATE OR REPLACE FUNCTION public.finalize_trip_change_proposal",
  "active_accepted_trip_required",
  "counterparty_approval_required",
  "service_role_required",
  "trusted_route_and_fare_required",
  "idx_trip_change_proposals_one_pending",
  "expires_at<=now()",
];
for (const fragment of required) {
  assert.ok(migration.includes(fragment), `Missing secure trip-change contract: ${fragment}`);
}
assert.match(migration,/REVOKE ALL ON FUNCTION public\.finalize_trip_change_proposal\([\s\S]*?FROM PUBLIC,anon,authenticated/);
assert.match(migration,/GRANT EXECUTE ON FUNCTION public\.finalize_trip_change_proposal\([\s\S]*?TO service_role/);
assert.match(migration,/target_user<>auth\.uid\(\) THEN RAISE EXCEPTION 'counterparty_approval_required'/);
assert.match(migration,/status::text NOT IN \\('accepted','in_progress'\\)/);
console.log("Trip change proposal security contract passed.");
