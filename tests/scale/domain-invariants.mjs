import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

const [
  activeRequestBanner,
  taxiRequestFunction,
  providerGuards,
  paymentWebhook,
  loadTest,
] = await Promise.all([
  read("../../expo-app/src/components/active-customer-request-banner.tsx"),
  read("../../supabase/functions/auto-taxi-pricing/index.ts"),
  read("../../drizzle/migrations/0060_guard_provider_request_mutations.sql"),
  read("../../supabase/functions/zaincash-webhook/index.ts"),
  read("../load/mamnoon-api.js"),
]);

// Customer contract: multiple intentional requests remain possible; the banner
// is a reminder/navigation aid for the latest open request, not a submit lock.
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
  /if\\s*\\(\\s*body\\.action\\s*!==\\s*"create"\\s*\\)\\s*return json/,
  "Taxi request creation must remain an explicit create action.",
);
assert.match(
  taxiRequestFunction,
  /\.from\("service_requests"\)\.insert\(insert\)/,
  "The taxi request path must preserve intentional request creation.",
);

// Provider contract: acceptance must be serialized and must reject a provider
// who already owns accepted/in-progress work, regardless of their active role.
assert.match(
  providerGuards,
  /SELECT \* INTO r FROM public\.service_requests WHERE id = _request_id FOR UPDATE;/,
  "Acceptance must lock the request row.",
);
assert.match(
  providerGuards,
  /PERFORM pg_advisory_xact_lock\(/,
  "Acceptance must serialize provider active-work checks.",
);
assert.match(
  providerGuards,
  /active\.provider_id = auth\.uid\(\) AND active\.status IN \('accepted', 'in_progress'\)/,
  "A provider must not accept conflicting active work across roles.",
);
assert.match(
  providerGuards,
  /sr\.status IN \('pending', 'searching'\) AND sr\.provider_id IS NULL/,
  "Only an unassigned pending/searching request may be accepted.",
);

// Payment contract: webhook event IDs are deduplicated and successful payment
// effects are delegated to the database finalizer.
assert.match(
  paymentWebhook,
  /from\("zaincash_webhook_events"\)\.insert\(/,
  "ZainCash webhook events must be recorded.",
);
assert.match(
  paymentWebhook,
  /error\?\.code === "23505"[\s\S]*?duplicate:\s*true/,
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
