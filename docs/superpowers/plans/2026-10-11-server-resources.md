# Server resource optimization implementation plan

Goal: reduce RAM peaks, repeated database/filesystem work, and idle resource use on a 2 vCPU / 4 GB server while preserving output quality and the existing Bun/SvelteKit architecture.

Design authority: the code audit and optimization proposal approved by the user with “execute it.” Work on local branch `codex/reduce-server-resources`; keep existing untracked reference files intact.

## Tasks and verification

- [x] File-backed media: local copy/stream and S3 streaming methods, temporary download ownership and cleanup, worker streaming checksums, video export from file, and ranged HTTP streaming. Regression tests cover bytes, ranges, size limits, and cleanup on error.
- [x] Database reads: SQL stage filtering/counts/pagination with equivalent workflow semantics; scope slide queries; page assets and cache bounded storage scans. Add additive query indexes in a numbered migration. Regression tests cover mixed states, empty pages, search escaping, expiry and parallel callers.
- [x] Renderer lifecycle: shared Chromium leases, idle shutdown, failed-page cleanup, disconnected-browser recovery; bound FFmpeg threads and subprocess runtime. Keep CRF/preset defaults. Test acquisition/release races, error paths and encoder arguments.
- [x] Worker scheduling: exponential idle backoff capped at 10 seconds, drain ready jobs without an extra delay, interruptible idle sleep and graceful shutdown. Test idle/error/busy transitions.
- [x] Integration: run focused regression tests, Svelte checks and production build; apply additive indexes to local database and inspect EXPLAIN. Run larger suite only with disposable database/storage. Benchmark production idle, file movement and representative local video with isolated fixtures; report measurement scope and pre-existing failures.

## Constraints and review focus

No Go/Rust rewrite, no image-quality downgrade, no live external publishing or AI requests for benchmarks, no destructive tests against the user's local snapshot. Only local index additions; no deployment or remote database changes. Preserve missing-file filtering and asset cleanup actions. Validate temporary resources are released even when storage, decoding or database writes fail; range requests must never download entire S3 files.

## Progress

- Initial branch created. Storage, database reads and renderer changes assigned to separate agents with non-overlapping ownership; root owns worker integration, HTTP streaming, docs and final validation.
- Existing `tests/worker.test.ts` deletes all jobs; therefore full-suite execution requires an isolated database. This is a required test constraint, not a reason to run it against the active snapshot.

- Completed file-backed worker imports, render persistence, remote range streaming and bounded browser artifact uploads.
- Added SQL pagination, cached asset inventory and seven indexes; local snapshot was backed up before additive index application. Queue EXPLAIN uses its new range index.
- Completed shared browser leases/idle cleanup, bounded render subprocesses and adaptive worker polling with verified graceful shutdown.
- Final verification: 48 focused tests pass, real video fixture passes, production build passes, authenticated production smoke checks pass. Five broader test failures and 14 type errors were reproduced on the original revision. Independent review found no actionable regressions.
- Measured file persistence and production idle RSS; representative video was validated for correctness and elapsed test time, without claiming comparative encoder CPU/RAM savings. Detailed scope and operating instructions are in `docs/server-resource-optimization.md`.
- Restarted the local dev app and worker with updated code. No remote deployment or push.
