import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

const [
  activeRequestBanner,
  taxiRequestFunction,
  dispatchIsolation,
  workerOfferAcceptance,
  paymentWebhook,
  loadTest,
] = await Promise.all([
  read("../../expo-app/src/components/active-customer-request-banner.tsx"),
  read("../../supabase/functions/auto-taxi-pricing/index.ts"),
  read("../../supabase/migrations/20261127052529_role_isolation_dispatch_v1.sql"),
  read("../../supabase/migrations/20261201131505_fix_worker_offer_acceptance_provider_role_check.sql"),
  read("../../supabase/functions/zaincash-webhook/index.ts"),
  read("../load/mamnoon-api.js"),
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
  /\.from\("service_requests"\)\.insert\(insert\)/,
  "The taxi request path must preserve intentional request creation.",
);

// Role isolation contract: a provider may work independently in multiple roles,
// while conflicting active work within the same role is serialized atomically.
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

// Worker offer acceptance must lock and revalidate the request/provider before
// changing ownership, and must check the worker role and team participation.
assert.match(workerOfferAcceptance, /PERFORM pg_advisory_xact_lock\(/);
assert.match(workerOfferAcceptance, /sr\.provider_role = 'worker'/);
assert.match(workerOfferAcceptance, /sr\.status IN \('pending','searching','accepted','in_progress'\)/);
assert.match(workerOfferAcceptance, /service_request_providers/);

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
