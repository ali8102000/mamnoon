# Mamnoon merge and release audit — 2026-12-21

This report records the GitHub default-branch state and the latest CI/build results checked on 2026-12-21. It supersedes the earlier scale inventory's PR-open status notes where those notes are now stale.

## Default branch heads

| App | Repository | Verified latest main commit |
|---|---|---|
| Customer | [mamnoon](https://github.com/ali8102000/mamnoon) | `7c5aaa78e45f860795ef79a16932f4a9505fd9dc` |
| Captain | [captain-mamnoon](https://github.com/ali8102000/captain-mamnoon) | `e1e3e08f0c8483a02071c0802da3a10220e12e55` |
| Naql | [naql-mamnoon](https://github.com/ali8102000/naql-mamnoon) | `03bb967f2a30de81a3c60bfd73ddd63a84202bab` |
| Usta | [usta-mamnoon](https://github.com/ali8102000/usta-mamnoon) | `8213135b064cb05edfb122c769093a101f1c3cf9` |

## Recent merged work

The following latest PRs were confirmed merged (closed with `merged=true`):

- Customer: [#92](https://github.com/ali8102000/mamnoon/pull/92), [#95](https://github.com/ali8102000/mamnoon/pull/95), [#94](https://github.com/ali8102000/mamnoon/pull/94), [#93](https://github.com/ali8102000/mamnoon/pull/93), [#91](https://github.com/ali8102000/mamnoon/pull/91), [#90](https://github.com/ali8102000/mamnoon/pull/90), [#89](https://github.com/ali8102000/mamnoon/pull/89), [#88](https://github.com/ali8102000/mamnoon/pull/88), [#86](https://github.com/ali8102000/mamnoon/pull/86), [#84](https://github.com/ali8102000/mamnoon/pull/84), [#83](https://github.com/ali8102000/mamnoon/pull/83), [#82](https://github.com/ali8102000/mamnoon/pull/82), [#80](https://github.com/ali8102000/mamnoon/pull/80), [#78](https://github.com/ali8102000/mamnoon/pull/78).
- Captain: [#80](https://github.com/ali8102000/captain-mamnoon/pull/80), [#79](https://github.com/ali8102000/captain-mamnoon/pull/79), [#78](https://github.com/ali8102000/captain-mamnoon/pull/78), [#75](https://github.com/ali8102000/captain-mamnoon/pull/75), [#74](https://github.com/ali8102000/captain-mamnoon/pull/74), [#73](https://github.com/ali8102000/captain-mamnoon/pull/73), [#72](https://github.com/ali8102000/captain-mamnoon/pull/72), [#71](https://github.com/ali8102000/captain-mamnoon/pull/71), [#69](https://github.com/ali8102000/captain-mamnoon/pull/69).
- Naql: [#83](https://github.com/ali8102000/naql-mamnoon/pull/83), [#82](https://github.com/ali8102000/naql-mamnoon/pull/82), [#81](https://github.com/ali8102000/naql-mamnoon/pull/81), [#78](https://github.com/ali8102000/naql-mamnoon/pull/78), [#77](https://github.com/ali8102000/naql-mamnoon/pull/77), [#76](https://github.com/ali8102000/naql-mamnoon/pull/76), [#75](https://github.com/ali8102000/naql-mamnoon/pull/75), [#74](https://github.com/ali8102000/naql-mamnoon/pull/74), [#72](https://github.com/ali8102000/naql-mamnoon/pull/72).
- Usta: [#83](https://github.com/ali8102000/usta-mamnoon/pull/83), [#82](https://github.com/ali8102000/usta-mamnoon/pull/82), [#81](https://github.com/ali8102000/usta-mamnoon/pull/81), [#78](https://github.com/ali8102000/usta-mamnoon/pull/78), [#77](https://github.com/ali8102000/usta-mamnoon/pull/77), [#76](https://github.com/ali8102000/usta-mamnoon/pull/76), [#75](https://github.com/ali8102000/usta-mamnoon/pull/75), [#74](https://github.com/ali8102000/usta-mamnoon/pull/74), [#72](https://github.com/ali8102000/usta-mamnoon/pull/72).

The recent groups include tracking-map and ETA improvements, traffic-aware route rendering, magnifier/viewport synchronization, Android safe-area fixes, Arabic launch animations, request-history fixes, and the four-app scale-foundation work.

## Open PRs

The GitHub PR search returned **zero open PRs** in each of the four repositories immediately before this audit's follow-up work. This audit then opened [customer PR #96](https://github.com/ali8102000/mamnoon/pull/96) for taxi retry idempotency. Older closed/unmerged PRs were not reopened or merged blindly: several overlap with newer merged replacements, and the rest require a file-level comparison before any recovery.

## CI, APK and AAB verification

All latest default-branch checks inspected for the four heads completed successfully:

| App | TypeScript / web | Role isolation | Secret scan | APK | Play AAB |
|---|---|---|---|---|---|
| Customer | Success | Success | Success | Success | Success |
| Captain | Success | Success | Success | Success | Success |
| Naql | Success | Success | Success | Success | Success |
| Usta | Success | Success | Success | Success | Success |

The APK jobs also passed shared-logic tests, native route/screen parity, app identity/configuration, Maps-key validation, standalone release build, official upload-key signing, and direct GitHub Release publication. The AAB jobs passed signing verification and the Play Store AAB upload step.

Direct APK assets:
- [Customer APK](https://github.com/ali8102000/mamnoon/releases/download/customer-official-customer-official-apk-707-1/Mamnoon-Customer-Official.apk)
- [Captain APK](https://github.com/ali8102000/captain-mamnoon/releases/download/captain-official-apk-418-1/Mamnoon-Captain-Official.apk)
- [Naql APK](https://github.com/ali8102000/naql-mamnoon/releases/download/naql-official-apk-435-1/Mamnoon-Naql-Official.apk)
- [Usta APK](https://github.com/ali8102000/usta-mamnoon/releases/download/usta-official-apk-442-1/Mamnoon-Usta-Official.apk)

**Release distinction:** a successful AAB upload step is not proof of a public Play Store rollout. No public rollout is asserted here. CI signing verification is also not a real-device installation test.

## Scale-readiness blockers

1. **Supabase migration provenance:** the existing read-only inventory records 354 applied production migration versions and materially different local migration version sets across the four repositories. The prefix/count comparison is not a checksum or semantic comparison. Reconcile filenames, SQL bodies, checksums, dependencies, and live function definitions before applying any migration. Do not copy or replay migrations based on counts.
2. **Load testing:** the k6 workflow is staging-only and read-only, with a conservative 1–500 VU ceiling. It has not been run because no isolated staging endpoint was verified. It is not a dispatch/GPS simulation or a 100M-user certification.
3. **Retry correctness:** the taxi create endpoint had no persisted client idempotency key. A same-intent retry after a lost response could create another request. The [follow-up PR #96](https://github.com/ali8102000/mamnoon/pull/96) adds a per-customer UUID key, payload hash, unique database index, client persistence, and contract tests. It must pass CI and be reviewed before merge; the schema migration must be tested on isolated staging before any production rollout.
4. **Operational certification:** measured peak RPS, concurrent trips, GPS update fan-out, Realtime socket capacity, database saturation, payment replay/concurrency, backup restore, failover, observability, and SLO/error-budget evidence are still required.

## Safety boundaries

This audit and the retry-correctness PR do not apply database migrations, alter production data, create paid infrastructure, change Supabase secrets, modify signing keys, or change Play Console settings. The customer home screen is not part of this work. **100M MAU remains a planning target, not a measured or certified current capacity.**
