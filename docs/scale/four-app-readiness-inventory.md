# Four-app scale readiness inventory

**Captured:** 2026-12-21  
**Scope:** GitHub default-branch inventory only. No production database, app code, signing material, or deployment was changed by this inventory.

## Repositories and current default-branch heads

| App | Repository | Main SHA | Supabase migration files | GitHub workflows |
|---|---|---|---:|---:|
| Customer | `ali8102000/mamnoon` | `7b5c00f95bf3577b74a4794be3c8bd07a5247ff6` | 361 | 14 |
| Captain | `ali8102000/captain-mamnoon` | `25eb85b787cfe831dd2684ea43cef84b5db1db52` | 287 | 8 |
| Naql | `ali8102000/naql-mamnoon` | `cee523d693f85405fc8224533d043e8cbae89751` | 290 | 8 |
| Usta | `ali8102000/usta-mamnoon` | `ae0da16d50fb32e44ade25484b402c5d507d7220` | 290 | 8 |

All four repositories contain an Expo app using Expo SDK 54 and React Native 0.81.5. Their root web packages use TypeScript, React 19, Vite 8, Vitest 4, and Supabase JS 2. The customer mobile package includes a customer-search-sheet regression script in addition to the common route/screen parity, routing, splash, and live-tracking checks.

## Migration parity: blocking prerequisite

The four repositories each contain 78 files under `drizzle/migrations`, including `0077_performance_indexes.sql`. This filename/count match is not proof that the SQL contents are identical or that they match the live database.

The `supabase/migrations` directories are not aligned:
- Customer: 361 files
- Captain: 287 files
- Naql: 290 files
- Usta: 290 files

A filename comparison against customer `main` shows captain lacks many customer-side migration files and has at least two migration files not present in customer; Naql and Usta each have a different set of extra files and also lack many customer migrations. The three provider repositories are closer to each other than to customer, but must still be compared pairwise and against the live Supabase migration history.

**Do not copy, renumber, delete, squash, or replay migrations to fix these counts.** Before any schema change:
1. Export/read the live `supabase_migrations.schema_migrations` history.
2. Compare migration version, filename, checksum/content, and execution state for every repo.
3. Identify app-specific migrations versus shared schema migrations.
4. Design one canonical shared migration source plus explicitly scoped app-specific migrations.
5. Verify the plan against a disposable local database or isolated staging database before production.

## Existing quality baseline

The repositories expose root scripts for TypeScript checks, unit tests, lint, and production build. Mobile packages expose Expo type/parity scripts. Existing performance audit documents report pagination, image optimization, skeleton loading, and index work in the mobile apps; these documents are historical evidence, not a fresh rerun of those checks on the current default-branch heads.

The current scale-foundation PR adds an architecture blueprint and a staging-only k6 starter. Its initial static validation passed, but k6 has not run because no isolated staging endpoint exists. The load script is not a 100M-user simulator and does not certify capacity.

### Live migration-version reconciliation snapshot (read-only)

The connected production project's migration history currently returns **354 applied version entries**. A read-only comparison of the first 14-digit version prefix in each repository's `supabase/migrations/*.sql` filenames gives:

| Source | Local SQL files | Version keys also present in live history | Live version keys absent locally | Local version keys absent from live history |
|---|---:|---:|---:|---:|
| Customer | 361 | 286 | 68 | 75 |
| Captain | 287 | 242 | 112 | 45 |
| Naql | 290 | 242 | 112 | 48 |
| Usta | 290 | 242 | 112 | 48 |

**Interpretation limit:** this is a version-key comparison, not a SQL checksum or semantic-equivalence comparison. Some local files contain an additional timestamp in the filename or may represent renamed/repacked migrations. The result proves the four local migration directories cannot safely be replayed or treated as identical to the live history; it does not prove that every unmatched file represents missing schema behavior.

Next read-only reconciliation must map each unmatched file to its live migration by SQL body/objects and dependency order, identify duplicate or renamed migrations, and verify the actual function/table definitions currently deployed. Do not replay the 68/112 missing version keys or apply local-only files based on counts alone.

## Request, dispatch, and payment path findings

Read-only inspection of the customer repository's current migrations and Edge Functions found:

- **Customer request creation:** the taxi Edge Function creates a row directly in `service_requests`; the inspected create path does not persist an idempotency key. A client retry after a timeout can therefore be a duplicate-action risk. The fix needs an additive, uniquely constrained request idempotency contract and must distinguish a retry from a new intentional request. Do not block a customer from creating a second legitimate request.
- **Customer reminder:** `ActiveCustomerRequestBanner` queries open statuses and shows a shortcut to the latest open request. It does not block request creation. It currently surfaces one latest request rather than a count/list of all open requests.
- **Standard provider acceptance:** the current role-isolation migration locks the request row and takes a provider-plus-role advisory lock. Its active-work check is scoped to the same `provider_role`, so separate roles remain independent. Do not replace this with a global cross-role restriction.
- **Worker offer acceptance:** the later `accept_worker_service_offer` migration checks worker role, offer/request ownership, profile eligibility, team capacity, and existing worker assignments. It currently takes a fixed global advisory lock (`91840060`), which serializes worker-offer acceptances system-wide. This is a likely throughput hotspot; after migration provenance is reconciled, evaluate replacing it with a provider-scoped lock while preserving all row locks and eligibility checks.
- **ZainCash webhook:** webhook event IDs are inserted into `zaincash_webhook_events`; unique violations are acknowledged as duplicates. Successful payments are finalized through `finalize_zaincash_payment`, which locks the payment row and returns early when it is already paid. The redirect callback and webhook still need replay/concurrency tests around the same payment.
- **Important source-of-truth distinction:** the older consolidated `drizzle/migrations/0060` is not the latest role-isolation definition. Use the current Supabase migration history when reasoning about live behavior; never treat an older consolidated copy as authoritative without checksum/history reconciliation.

These are code-path findings, not proof of live runtime behavior. The worker lock optimization and request idempotency require a canonical migration plan and regression tests before any schema rollout.

### Live production schema and function verification

Read-only inspection of the connected production database and active Edge Function confirms:

- `service_requests` has no client idempotency-key column. It has a unique `request_code` index, but that is not a retry key supplied by the client.
- The database has a partial unique index `uq_one_active_request_per_provider_role` on `(provider_id, provider_role)` for `accepted/in_progress` rows. This is the database-level same-role active-work guard; preserve role independence.
- Active `auto-taxi-pricing` Edge Function is version 57. Its create path directly inserts into `service_requests` and returns the new request ID; the inspected deployed path does not persist a client idempotency key.
- The deployed `accept_service_request` and `accept_large_vehicle_request` use provider-and-role scoped advisory locks. The deployed `accept_worker_service_offer` still uses the fixed global advisory lock `91840060`.
- The deployed ZainCash finalizer locks the payment row, returns successfully if the payment is already paid, and uses a deterministic wallet transaction reference for wallet top-ups. The webhook separately deduplicates event IDs.

This verifies the taxi retry gap and worker-acceptance serialization hotspot against production definitions, without writing to production. A correct request idempotency change needs a new schema contract, unique constraint, client key lifecycle, and retry tests; it must not reuse `request_code` or block a genuinely new customer request.

### Proposed implementation contracts (design only; not deployed)

**Request idempotency**
1. The client creates a UUID once per user intent and persists it until the request result is known. A deliberate new request always gets a new UUID.
2. The server stores the key with the authenticated customer, operation, normalized-payload hash, and resulting request ID under a unique constraint.
3. A retry with the same key and same payload returns the original request ID; the same key with a different payload is rejected. The database insert and idempotency record must commit atomically.
4. Do not use the generated `request_code` as the idempotency key. Do not query for or block other open customer requests.

**Worker offer lock optimization**
- In `accept_worker_service_offer`, replace the fixed global lock only after migration reconciliation with a lock keyed to the offer owner and role: `hashtextextended(o.provider_id::text || ':worker', 0)`.
- This must use the same lock namespace as the provider-side worker acceptance path (`auth.uid()::text || ':worker'`) so both entry points serialize for the same worker, while unrelated workers proceed concurrently.
- Keep the existing row locks, offer expiry/ownership checks, worker profile and service eligibility, team capacity checks, active assignment checks, and the unique same-role active-request index.
- Add database concurrency tests for two customers accepting offers from one worker, one worker accepting two requests, and races between customer-side offer acceptance and provider-side acceptance.

These designs are not migrations and have not been applied. They must be implemented only after the canonical migration source is established and verified on an isolated database.

## No-cost next work order

1. **Migration provenance and parity:** read-only inventory and reconciliation plan; no production SQL.
2. **Four-app contract matrix:** request states, provider-role exclusivity, wallet/payment idempotency, customer multi-request behavior, and RLS ownership.
3. **Static correctness:** inspect request creation, offer acceptance, dispatch, GPS, and payment callback paths in all four apps and their Edge Functions.
4. **Regression tests:** deterministic unit/contract tests for duplicate retries, concurrent acceptance, cross-role conflicts, and customer reminders for existing open requests.
5. **Observability baseline:** define metrics and dashboards that can be implemented with existing free tooling without enabling paid retention or paid services.
6. **Staging/load tests:** defer creation of any paid Supabase branch/project and any load run until the owner explicitly approves a cost and an isolated endpoint exists.
7. **Capacity certification:** only after representative traffic models, staged tests, failure drills, and measured per-cell capacity.

## Non-negotiable safeguards

- No paid Supabase branch/project, plan upgrade, external paid service, or billing change without separate explicit approval.
- No production migration, SQL cleanup, or deployment as part of this inventory.
- No changes to JKS files, upload keys, signing certificates, GitHub secrets, or Play Console.
- Do not edit the customer app home screen (`expo-app/app/home.tsx`).
- Preserve the customer's ability to create multiple intentional requests; idempotency protects only retries of the same action.
- Enforce provider conflicting-active-work rules atomically and by role according to product rules.
- Keep the four apps independent and preserve their app-specific behavior.

## Exit criteria for the 100M MAU target

100M MAU is a planning target, not a simultaneous-connection target and not a current capacity claim. Certification requires a forecast of DAU/MAU, peak concurrency, API RPS, dispatch fan-out, active trips, GPS updates/sec, Realtime sockets, payment callbacks, storage, and egress. Each regional cell must then pass staged normal/peak/spike/soak/failover tests against agreed SLOs before its tested capacity is counted.


## Follow-up live technician-dispatch audit (2026-12-21)

A second read-only audit of the deployed production definitions verified:

- `advance_service_dispatch` joins `worker_services` on the exact request `service_id`, checks the worker role, approved/available state, suspension, and exact `worker_profiles.level = service_requests.level_required`. The service-request constraint requires an explicit supported level. The dispatch candidate query therefore does not intentionally cross-match a builder request to a carpenter solely because both accounts are workers.
- `accept_worker_service_offer` repeats the exact service match and locks the selected `worker_profiles` row. The deployed function also used a fixed global advisory lock `91840060`, causing unrelated workers' offer acceptances to serialize.
- `accept_service_request` already uses a provider-plus-role advisory lock. Its worker team-conflict subquery was not explicitly restricted to `provider_role = 'worker'`, which could create a false cross-role conflict if a provider is present in a team assignment from another role.
- The live worker candidate presence query checked role, online status, and freshness (5 minutes), but did not reject missing or poor GPS accuracy. The provider offer insert triggers independently enforce the wallet commission affordability gate and regional-service availability; this wallet protection is present even though it is not in the candidate CTE itself.
- `service_dispatch_queue` has a primary key on request ID and an index on `next_at`. The deployed processor used a global queue advisory lock `91840061` and a single cron worker, processing up to 100 requests serially per invocation. At the time of inspection the queue was empty, so no active queue backlog was observed. That snapshot does not measure peak throughput.

### Proposed fix committed to the customer scale PR (not deployed)

The scale PR now includes `20261221170000_scale_worker_dispatch_concurrency_and_presence.sql` and regression checks. The migration:
1. Replaces the global worker-offer acceptance lock with the same provider+worker lock namespace used by direct provider acceptance, while retaining the worker profile row lock and all existing eligibility checks.
2. Makes worker team-conflict checks explicitly role-scoped.
3. Rejects worker GPS fixes with missing accuracy or accuracy above 100 metres.
4. Removes the global queue-processing mutex and uses `FOR UPDATE OF service_requests SKIP LOCKED` so two independent cron workers can claim different requests without double-processing a request.
5. Uses a separate short-lived advisory lock only around cron worker creation/removal, preventing the idle-worker cleanup from racing with a newly enqueued request.

The migration is committed only to the open draft PR. It has **not** been applied to production or staging. Static regression checks passed in GitHub Actions; TypeScript, unit tests, and build were still running at the time of this note. A staging database concurrency test and k6 dispatch load test remain required before any deployment or capacity claim.
