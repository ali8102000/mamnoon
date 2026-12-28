import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(here, "../app/request/new.tsx"), "utf8");
const migration = readFileSync(resolve(here, "../../supabase/migrations/20261228080000_limit_customer_request_insert_columns.sql"), "utf8");

assert.doesNotMatch(source, /status:\s*["']pending["']/);
assert.doesNotMatch(source, /distance_km:\s*null|price_estimate:\s*null/);
assert.ok(source.includes("customer_price: proposedPrice"), "customer budget must be sent explicitly");
assert.ok(migration.includes("REVOKE INSERT ON public.service_requests FROM authenticated, anon, PUBLIC"));
assert.ok(migration.includes("GRANT INSERT ("));
assert.doesNotMatch(migration, /\b(status|provider_id|provider_role|commission|price_estimate|cash_settled_at|cash_received_iqd)\s*,?/);

console.log("Least-privilege request insert payload checks passed.");
