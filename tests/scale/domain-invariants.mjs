import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  createTaxiRequestIdempotencyKey,
  getTaxiRequestIdempotencyRecord,
  serializeTaxiRequestIdempotencyRecord,
} from "../../expo-app/src/lib/taxi-request-idempotency.js";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

const [
  activeRequestBanner,
  taxiRequestFunction,
  taxiRequestScreen,
  taxiIdempotencyMigration,
  supabaseEdgeCheckWorkflow,
  dispatchIsolation,
  workerOfferAcceptance,
  specialtyVisibility,
  strictWorkerLevel,
  dispatchConcurrency,
  paymentWebhook,
  loadTest,
  customerRequestScreen,
  urgencyGrantMigration,
  urgencyPricingMigration,
] = await Promise.all([
  read("../../expo-app/src/components/active-customer-request-banner.tsx"),
  read("../../supabase/functions/auto-taxi-pricing/index.ts"),
  read("../../expo-app/app/request/new.tsx"),
  read("../../supabase/migrations/20261223223916_taxi_request_idempotency_20261224010000.sql"),
  read("../../.github/workflows/supabase-edge-function-check.yml"),
  read("../../supabase/migrations/20261127052529_role_isolation_dispatch_v1.sql"),
  read("../../supabase/migrations/20261201131505_fix_worker_offer_acceptance_provider_role_check.sql"),
  read("../../supabase/migrations/20261115013510_enforce_exact_worker_specialty_visibility_and_acceptance.sql"),
  read("../../supabase/migrations/20261123062840_strict_worker_expert_dispatch_eligibility.sql"),
  read("../../supabase/migrations/20261221170000_scale_worker_dispatch_concurrency_and_presence.sql"),
  read("../../supabase/functions/zaincash-webhook/index.ts"),
  read("../load/mamnoon-api.js"),
  read("../../expo-app/app/request/[id].tsx"),
  read("../../supabase/migrations/20261221194500_customer_request_urgency_column_grants.sql"),
  read("../../supabase/migrations/20261118045835_request_waiting_urgency_multipliers.sql"),
]);

// Customer contract: intentional requests are allowed; the banner is a reminder
// and shortcut to the latest open request, not a one-open-request submission lock.
assert.match(
  activeRequestBanner,
  /\.in\("status",\s*\["pending",\s*"searching",\s*"accepted",\s*"in_progress"\]\)/,
  "The customer reminder must include every open request status.",
);
assert.match(
  activeRequestBanner,
  /\.order\("created_at",\s*\{\s*ascending:\s*false\s*\}\)[\s\S]*?\.limit\(1\)[\s\S]*?\.maybeSingle\(\)/,
  "The reminder should navigate to the latest open request without blocking new requests.",
);
assert.match(
  taxiRequestFunction,
  /if\s*\(\s*body\.action\s*!==\s*"create"\s*\)\s*return json/,
  "Taxi request creation must remain an explicit create action.",
);
assert.match(
  taxiRequestFunction,
  /\.from\("service_requests"\)\.insert\(requestInsert\)/,
  "The taxi request path must preserve intentional request creation.",
);
assert.match(taxiRequestScreen, /getTaxiRequestIdempotencyRecord\(savedIdempotencyRecord, taxiRequestIntent\)/);
assert.match(taxiRequestScreen, /clientRequestId: idempotencyRecord\.key/);
assert.match(taxiRequestFunction, /client_request_key: clientRequestId/);
assert.match(taxiRequestFunction, /client_request_hash: payloadHash/);
assert.match(supabaseEdgeCheckWorkflow, /supabase\/functions\/auto-taxi-pricing\/index\.ts/);
const clientIntentBlock = taxiRequestScreen.slice(
  taxiRequestScreen.indexOf("const taxiRequestIntent"),
  taxiRequestScreen.indexOf("const idempotencyRecord"),
);
assert.doesNotMatch(clientIntentBlock, /expectedPriceEstimate/);
assert.match(taxiRequestFunction, /IDEMPOTENCY_KEY_REUSED/);
assert.ok(
  taxiRequestFunction.indexOf("if (clientRequestId && idempotencyPayloadHash)") <
    taxiRequestFunction.indexOf("route(body.from, body.to, admin)"),
  "An identical retry must resolve before current route traffic and fare are recalculated.",
);
const intentHashBlock = taxiRequestFunction.slice(
  taxiRequestFunction.indexOf("const idempotencyPayloadHash"),
  taxiRequestFunction.indexOf("if (clientRequestId && idempotencyPayloadHash)"),
);
assert.doesNotMatch(intentHashBlock, /expectedPriceEstimate|trafficPercent|routeData/);
assert.match(taxiIdempotencyMigration, /char_length\(client_request_hash\)\s*=\s*64/);
assert.match(
  taxiIdempotencyMigration,
  /CREATE UNIQUE INDEX IF NOT EXISTS uq_service_requests_customer_client_request_key/,
  "The database must enforce one request per customer and idempotency key.",
);

// UUID formatting, same-intent retry reuse, and changed-intent isolation.
const deterministicKey = createTaxiRequestIdempotencyKey((bytes) => bytes.fill(0));
assert.equal(deterministicKey, "00000000-0000-4000-8000-000000000000");
const taxiIntent = { action: "create", pickup: "A", destination: "B" };
const savedTaxiRecord = serializeTaxiRequestIdempotencyRecord({
  key: deterministicKey,
  fingerprint: JSON.stringify(taxiIntent),
  reused: false,
});
const retriedTaxiRecord = getTaxiRequestIdempotencyRecord(savedTaxiRecord, taxiIntent);
assert.equal(retriedTaxiRecord.key, deterministicKey);
assert.equal(retriedTaxiRecord.reused, true);
const changedTaxiRecord = getTaxiRequestIdempotencyRecord(
  savedTaxiRecord,
  { ...taxiIntent, destination: "C" },
  () => "11111111-1111-4111-8111-111111111111",
);
assert.notEqual(changedTaxiRecord.key, deterministicKey);
assert.equal(changedTaxiRecord.reused, false);

// Specialty contract: service requests require an explicit level and worker
// visibility/acceptance must match the exact service_id, not just worker role.
assert.match(specialtyVisibility, /ws\.service_id\s*=\s*r\.service_id/);
assert.match(specialtyVisibility, /service_id\s+IS\s+NOT\s+NULL/);
assert.match(strictWorkerLevel, /wp\.level\s*=\s*r\.level_required/);
assert.match(strictWorkerLevel, /level_required\s+IS\s+NOT\s+NULL/);

// Role isolation contract: independent roles use provider+role locks and
// conflicting active work is checked only inside the matching role.
assert.match(
  dispatchIsolation,
  /pg_advisory_xact_lock\(hashtextextended\(auth\.uid\(\)::text\|\|':'\|\|v_role,0\)\)/,
  "Standard provider acceptance must use a provider-and-role scoped lock.",
);
assert.match(
  dispatchIsolation,
  /a\.provider_id=auth\.uid\(\) AND a\.provider_role=v_role AND a\.status IN \('accepted','in_progress'\)/,
  "Standard provider acceptance must prevent conflicting work within the same role.",
);
assert.match(
  dispatchIsolation,
  /sr\.provider_role='large_driver'[\s\S]*?sr\.status IN \('accepted','in_progress'\)/,
  "Large-driver acceptance must enforce its own role-specific active-work guard.",
);

// Worker offer acceptance keeps exact service/profile validation but replaces
// the global mutex with the same provider+worker lock as direct acceptance.
assert.match(workerOfferAcceptance, /ws\.service_id = r\.service_id/);
assert.match(
  dispatchConcurrency,
  /(?:pg_catalog\.)?hashtextextended\(o\.provider_id::text \|\| ':worker', 0\)/,
  "Customer-side worker offer acceptance must share the provider+worker lock.",
);
assert.match(
  dispatchConcurrency,
  /ar\.provider_role='worker'/,
  "Worker team conflicts must not leak across provider roles.",
);
assert.match(
  dispatchConcurrency,
  /sr\.provider_role = 'worker'/,
  "Customer-side worker-offer team conflicts must be role-scoped too.",
);
assert.match(
  dispatchConcurrency,
  /accuracy_m IS NOT NULL AND pp\.accuracy_m <= 100/,
  "Stale or inaccurate GPS fixes must not enter the worker candidate pool.",
);

// Dispatch concurrency: lock the request row first, then let each worker skip
// rows already claimed by another worker. Scheduler changes alone are serialized.
assert.match(dispatchConcurrency, /FOR UPDATE OF r SKIP LOCKED/);
assert.match(dispatchConcurrency, /mamnoon-service-dispatch-2/);
assert.match(dispatchConcurrency, /pg_advisory_xact_lock\(91840062\)/);
const serviceProcessor = dispatchConcurrency.match(
  /CREATE OR REPLACE FUNCTION public\.process_service_dispatch\(\)[\s\S]*?\$function\$;/,
)?.[0] ?? "";
assert.ok(serviceProcessor, "The migration must define the service queue processor.");
assert.doesNotMatch(
  serviceProcessor,
  /pg_advisory_xact_lock\(91840061\)/,
  "The service queue processor must not retain the old global processing mutex.",
);

// Cross-role and retry locks must be scoped, never shared global mutexes.
assert.match(
  dispatchConcurrency,
  /(?:pg_catalog\.)?hashtextextended\(o\.provider_id::text \|\| ':large_driver', 0\)/,
  "Large-vehicle offer acceptance must use a provider+role scoped lock.",
);
assert.match(
  dispatchConcurrency,
  /hashtextextended\(_request_id::text \|\| ':taxi_dispatch_retry', 0\)/,
  "Taxi retry locking must be scoped to the request.",
);
assert.match(
  dispatchConcurrency,
  /hashtextextended\(_request_id::text \|\| ':large_vehicle_dispatch_retry', 0\)/,
  "Large-vehicle retry locking must be scoped to the request.",
);
assert.match(
  dispatchConcurrency,
  /process_taxi_dispatch[\s\S]*?FOR UPDATE OF r SKIP LOCKED/,
  "Concurrent taxi queue workers must skip requests already claimed by another worker.",
);


// Customer urgency must be restricted in the UI and enforced by the owner-scoped RPC.
assert.match(
  customerRequestScreen,
  /if \(!\["pending", "searching"\]\.includes\(request\.status\) \|\| request\.provider_id\)/,
  "Urgency must be blocked in the UI after assignment or when the request is no longer searching.",
);
assert.match(
  customerRequestScreen,
  /\.rpc\("apply_request_urgency",\s*\{\s*_request_id: id,\s*_multiplier: multiplier,/,
  "Urgency price changes must use the database RPC instead of direct client-side updates.",
);
assert.match(urgencyPricingMigration, /CREATE OR REPLACE FUNCTION public\.apply_request_urgency/);
assert.match(urgencyPricingMigration, /r\.customer_id <> auth\.uid\(\)/);
assert.match(urgencyPricingMigration, /r\.status NOT IN \('pending','searching'\) OR r\.provider_id IS NOT NULL/);
assert.match(
  urgencyGrantMigration,
  /GRANT UPDATE \([\s\S]*taxi_urgency_enabled,[\s\S]*service_urgency_enabled,[\s\S]*large_vehicle_urgency_enabled[\s\S]*\) ON TABLE public\.service_requests TO authenticated;/,
  "Authenticated customers receive column-level update access to urgency flags only.",
);
assert.match(
  urgencyGrantMigration,
  /has_column_privilege\('authenticated', 'public\.service_requests', 'status', 'UPDATE'\)[\s\S]*has_column_privilege\('authenticated', 'public\.service_requests', 'customer_price', 'UPDATE'\)/,
  "The migration must assert that sensitive request columns remain non-updatable.",
);

// Payment contract: webhook event IDs are deduplicated and successful payment
// effects are delegated to the authoritative database finalizer.
assert.match(
  paymentWebhook,
  /from\("zaincash_webhook_events"\)\.insert\(/,
  "ZainCash webhook events must be recorded.",
);
assert.match(
  paymentWebhook,
  /eventInsert\.error\?\.code==="23505"[\s\S]*?duplicate:true/,
  "Repeated webhook event IDs must be acknowledged as duplicates.",
);
assert.match(
  paymentWebhook,
  /rpc\("finalize_zaincash_payment"/,
  "Successful payment must use the authoritative database finalizer.",
);

// Load test contract: staging-only, bounded VUs, and production project guard.
assert.match(loadTest, /targetEnv !== 'staging'/);
assert.match(loadTest, /peakVus < 1 \|\| peakVus > 500/);
assert.match(loadTest, /enteiolvirenbhkyskgb/);

console.log("Scale domain invariants: all checks passed.");
