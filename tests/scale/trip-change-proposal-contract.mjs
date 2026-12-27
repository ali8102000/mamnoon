import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../../supabase/migrations/20261222180901_secure_trip_change_proposals.sql", import.meta.url),
  "utf8",
);
const largeTransportMigration = readFileSync(
  new URL("../../supabase/migrations/20261227222411_20261222182300_allow_large_transport_stops.sql", import.meta.url),
  "utf8",
);
const edgeFunction = readFileSync(
  new URL("../../supabase/functions/auto-taxi-pricing/index.ts", import.meta.url),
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
assert.match(migration,/status::text NOT IN \('accepted','in_progress'\)/);
const finalizeActionIndex = edgeFunction.indexOf('if(body?.action==="finalizeChange")');
const customerRoleGateIndex = edgeFunction.indexOf('const {data:roles,error:rolesError}');
assert.ok(finalizeActionIndex >= 0 && customerRoleGateIndex > finalizeActionIndex,
  "Approved trip changes must be handled before the customer-only quote role gate");
assert.match(edgeFunction,/proposal\.target_user!==user\.id/,
  "Only the proposal's approved counterparty may finalize a change");
const serviceFinalizerIndex = edgeFunction.indexOf('if(request.type==="service")');
const routeCalculationIndex = edgeFunction.indexOf('const from={lat:Number(request.pickup_lat)');
assert.ok(serviceFinalizerIndex >= 0 && routeCalculationIndex > serviceFinalizerIndex,
  "Usta work-hour extensions must be handled without requiring taxi route coordinates");
assert.match(edgeFunction,/payload\.extra_work_hours/,
  "Usta work-hour extension must be validated and finalized");
console.log("Trip change proposal security contract passed.");

assert.match(largeTransportMigration,/r\.vehicle_category::text='large' AND _change_type<>'trip_options'/,
  "Large transport may submit wait-time changes only through trip options");
assert.match(largeTransportMigration,/r\.type::text<>'taxi'/,
  "Non-taxi service requests must not submit vehicle wait-time changes");
assert.match(largeTransportMigration,/taxi_trip_type_not_supported/,
  "Large transport must not receive unsupported round-trip tariff types");
