# Mamnoon 100M MAU Scale Architecture (Target Blueprint)

**Status:** design baseline only — not deployed, not load-tested, not a capacity certification.  
**Target:** 100,000,000 monthly active users (MAU) across the four Mamnoon apps. This is not a claim of 100M simultaneous connections.

## 1. Capacity definition

MAU alone does not determine infrastructure capacity. Before sizing production, measure and model:
- DAU/MAU and hourly active-user distribution by country and governorate.
- Peak concurrent sessions and authenticated API requests/second (RPS).
- Requests created per second by service type, dispatch fan-out, and acceptance contention.
- Active trips, GPS updates/second, connected Realtime sockets, and messages/second.
- Read/write ratio, payload sizes, media egress, map/routing provider calls, and payment callbacks.

The load model must be derived from anonymized production telemetry or an agreed forecast. Do not equate 100M MAU with 100M concurrent sockets.

## 2. Target topology: regional cells, not one giant project

A single Supabase project is not the target topology for 100M MAU. Use a cell-based architecture:

1. **Global control plane**
   - Account identity and session validation.
   - App configuration, feature flags, service catalog, and region/cell directory.
   - Global abuse controls and operational control plane.
   - No high-volume GPS stream or hot dispatch tables here.

2. **Regional data/compute cells**
   - Each cell owns a bounded geography and a defined user/traffic shard.
   - Cell-local API services, Postgres primary, connection pooler, cache, durable queue, object storage, and Realtime/Broadcast capacity.
   - Route each request to its owning cell using a stable region/cell mapping.
   - Keep request creation, offer acceptance, wallet ledger mutations, and dispatch ownership inside one cell/transaction boundary wherever possible.
   - Add cells horizontally after repeatable load tests; do not assume a larger database tier alone solves write throughput.

3. **Event backbone**
   - Transactional outbox in Postgres.
   - Durable broker/queue for dispatch, notifications, audit, and integrations.
   - At-least-once delivery with idempotent consumers, retry backoff, dead-letter queues, and replay tooling.
   - Never make payment correctness depend on an in-memory event or client retry.

4. **Realtime and location**
   - Use private, authorized Broadcast channels for trip state and ephemeral location fan-out where appropriate.
   - Keep Postgres Changes for low-volume administrative or non-hot data only.
   - Separate ephemeral GPS transport from durable trip history. Persist sampled/meaningful route points in bounded partitions; apply retention and TTL to ephemeral presence.
   - Coalesce location updates, apply adaptive sampling, and avoid one database write for every GPS callback.
   - Clients must reconnect with backoff and recover authoritative state from the API after disconnect.

5. **Search and geo**
   - Use PostGIS/geospatial indexes and bounded radius queries.
   - Cache static service catalog and regional configuration.
   - Avoid unbounded fan-out and N+1 provider queries.
   - Keep Google Routes/map provider traffic behind a quota-aware proxy with cache, timeout, circuit breaker, and budget alarms.

6. **Data growth**
   - Partition high-write tables (location history, notifications, audit/event tables) by time and/or cell after query-plan validation.
   - Define retention, archival, and deletion policies before adding partitions.
   - Add read replicas only for read-heavy workloads; they do not scale writes.
   - Use object storage for large immutable artifacts; do not store unbounded operational logs in hot Postgres tables.

## 3. Domain invariants that must remain true

- A customer may create multiple intentional requests. The UI must clearly remind them about existing open requests; it must not silently block legitimate new requests.
- Idempotency keys prevent accidental duplicate submission of the same action after retry/timeouts. A new user action receives a new key.
- A provider must not accept conflicting active work across roles if business rules prohibit it. Enforce this atomically in the database, not only in UI code.
- Offer acceptance and dispatch claiming must use transactional row locking/leases and a single authoritative state transition.
- Wallet and payment ledger writes must be idempotent, immutable, and reconciled against provider callbacks.
- Role isolation and RLS remain mandatory across all cells; no service-role key in mobile/web clients.

## 4. Initial service-level objectives (proposed; validate with product)

| Signal | Initial target |
|---|---:|
| Request create/read API | p95 < 500 ms, excluding third-party routing |
| Core API availability | 99.95% monthly |
| API 5xx rate | < 0.1% sustained |
| Dispatch enqueue-to-first-match | p95 < 2 s under agreed regional load |
| Payment/ledger duplicate effects | 0 |
| Duplicate dispatch acceptance | 0 |
| Realtime reconnect recovery | authoritative state restored within 5 s |
| Data durability | RPO <= 5 min; RTO <= 30 min (validate provider tier) |

These are engineering targets, not current measured performance.

## 5. Delivery gates

### Gate A — correctness and inventory
- Inventory every request creation/acceptance path across all four apps and Edge Functions.
- Document exact request statuses and role transition matrix.
- Add idempotency for request submission, offer acceptance, wallet, coupons, and payment callbacks.
- Verify cross-role provider exclusivity using concurrent transaction tests.
- Review RLS, SECURITY DEFINER grants, views, storage policies, and secret exposure.
- Reconcile the four repositories' schema/migration sources against the live project.

### Gate B — remove known hot spots
- Move high-volume trip fan-out from Postgres Changes to private Broadcast with authorization tests.
- Separate GPS ingestion/fan-out from durable route-point persistence.
- Replace serial, single-worker dispatch with bounded concurrent workers, leases, and backpressure.
- Add pagination, query budgets, query-plan checks, and cache for hot read paths.
- Retain/partition cron and event history with explicit retention.

### Gate C — platform engineering
- Build regional cell routing and cell provisioning automation.
- Add durable broker/outbox, cache, circuit breakers, and rate limits.
- Establish multi-region backups, restore drills, failover runbooks, and data residency policy.
- Add dashboards, distributed tracing, error budgets, and per-cell saturation alarms.

### Gate D — capacity certification
- Run staged load tests only in isolated staging cells.
- Test normal, peak, spike, soak, failover, reconnect storms, and provider outage scenarios.
- Increase traffic only while SLOs hold and database/queue/Realtime headroom remains.
- Certify each cell's tested capacity, then calculate the number of cells required for the forecast.
- Repeat at 1x, 2x, and 3x forecast peak before production rollout.

## 6. Explicit non-goals for this foundation commit

- No production database migration or cleanup.
- No Supabase plan upgrade, new project, region move, or paid resource creation.
- No deployment or secret changes.
- No customer home screen changes.
- No changes to JKS, upload keys, signing certificates, or Play Console.
- No claim that the system can currently serve 100M MAU.

## 7. First implementation order

1. Create an isolated staging environment and verify migration parity.
2. Add k6 baseline tests against staging endpoints with representative seeded data.
3. Fix request/dispatch/payment correctness and concurrency invariants.
4. Implement Realtime Broadcast + GPS pipeline behind a feature flag.
5. Implement durable dispatch workers and per-cell backpressure.
6. Load-test and tune before considering production rollout.
