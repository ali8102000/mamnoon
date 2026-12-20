# Mamnoon load testing

This folder contains a deliberately conservative k6 starter. It is not a 100M-user simulator and it must only run against an isolated staging environment.

## Prerequisites

- A dedicated Supabase staging project/cell with synthetic data.
- A harmless, representative read-only health/API endpoint configured for the test.
- k6 installed in the runner.
- No production credentials, customer data, payment endpoints, or write endpoints.

## Run

```bash
k6 run \
  -e TARGET_ENV=staging \
  -e TARGET_URL=https://YOUR-STAGING-HOST \
  -e TARGET_PATH=/YOUR-READ-ONLY-HEALTH-PATH \
  -e VUS_PEAK=50 \
  -e HOLD_DURATION=3m \
  tests/load/mamnoon-api.js
```

Optional: pass `AUTH_TOKEN` only for a dedicated synthetic staging account. Never put tokens in source control or command history.

## Safety and interpretation

- The script refuses to run unless `TARGET_ENV=staging`.
- It blocks the currently audited Mamnoon production project URL.
- Initial maximum is 500 virtual users. Raise it only after reviewing SLOs, provider quotas, database headroom, and staging cost.
- This baseline exercises one configured endpoint. It does not represent login, request creation, dispatch, GPS fan-out, payment, or a complete user journey.
- Do not infer MAU capacity from VUs. Build separate scenarios for measured user journeys and derive peak RPS from real/forecast DAU and action rates.
- Thresholds (p95 < 500 ms, p99 < 1 s, errors < 1%) are initial gates and must be adjusted per endpoint class.
- Never target production with load tests. Run staged 1x/2x/3x forecast peak, spike, soak, reconnect-storm, and dependency-failure tests in isolated environments.

## Required next scenarios

1. Authenticated read path with synthetic users.
2. Request create + idempotent retry (write path).
3. Concurrent provider offer acceptance (race-condition path).
4. Dispatch queue backlog and recovery.
5. GPS ingest + Broadcast fan-out with realistic trip density.
6. Payment callback replay/idempotency (mock provider only).
7. Multi-cell routing and failover.
