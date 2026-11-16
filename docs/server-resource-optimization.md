# Server resource optimizations

Implemented for the 2 vCPU / 4 GB deployment target, retaining Bun/SvelteKit and the existing rendering quality defaults.

## Changes

- Worker media imports, checksums and video export persistence operate on files and streams instead of loading entire videos into JavaScript buffers. Temporary files are released after success or failure. Existing buffer APIs remain available for compatibility.
- Local storage can copy files directly. S3 uploads stream files with a known length; downloads forward byte ranges. HTTP storage responses stream remote bodies. Browser render artifact uploads spool to disk while enforcing their manifest size limits and computing checksums. Ordinary multipart source uploads retain their existing implementation.
- Content filtering, counts and pagination execute in SQL. Detail pages fetch slides for their own outputs. The default content API page is now 24 items; API consumers should follow `hasMore` and `nextOffset` rather than assume one response contains the whole library.
- Asset pages display 48 items. Inventory scans use batches of 200, at most four concurrent storage checks and a shared 60-second cache. Imports made by another process can take up to a minute to appear in storage totals; deletion and browser artifact upload invalidate the web cache immediately.
- Image and video renderers share a leased Chromium instance within each process. The browser closes after 60 idle seconds. Active renders keep their lease until their pages and contexts close.
- Video renderer FFmpeg commands default to two codec threads and one filter thread, preserving CRF and preset selection. Render subprocess output is bounded and processes have a timeout. Native rendering can still dominate CPU and memory; thread limits do not impose a hard RAM ceiling.
- An idle worker backs off from 2 seconds to a 10-second cap and drains ready jobs immediately. A newly queued job after a long idle can wait up to that cap. Shutdown interrupts idle sleep and lets in-progress work finish.

## Configuration

The defaults work without adding environment variables. `.env.example` documents overrides:

| Variable | Default | Purpose |
| --- | --- | --- |
| `WORKER_MAX_IDLE_MS` | `10000` | Maximum idle polling delay |
| `RENDER_BROWSER_IDLE_MS` | `60000` | Browser idle close delay |
| `FFMPEG_THREADS` | `2` | Decoder and encoder threads |
| `FFMPEG_FILTER_THREADS` | `1` | Filter threads |
| `RENDER_PROCESS_TIMEOUT_MS` | `1800000` | Individual video render/probe timeout |

Use the production build for deployment rather than Vite's development server. From the project root, build with `bun run --filter web build`, then run `bun --env-file=.env apps/web/build/index.js` and the worker separately. Production requires a persistent `SESSION_SECRET`. Keep one worker on the small server unless measurements justify more concurrency. Thread limits may lengthen rendering on larger hosts.

## Database migration

`packages/database/drizzle/0010_resource_indexes.sql` adds seven indexes and changes no rows. Apply it once to existing databases using the deployment's normal SQL migration procedure after a backup; the schema declarations include the same indexes for new databases. Do not apply it again after a schema push has already created those indexes.

The seven indexes were applied only to the local `mokusocial_snapshot` database after a private backup at `/tmp/mokusocial-before-resource-indexes.sql`. The queue lookup changed from a table scan with filesort to a range lookup using `jobs_status_scheduled_idx`. No remote database or deployment was changed.

## Measurements on the local development machine

These are local observations, not a benchmark of the 2 vCPU / 4 GB production host.

| Check | Result | Scope |
| --- | --- | --- |
| Buffered save of a synthetic 300 MiB file | 347.7 MiB peak RSS, 823 ms | Fresh Bun process, local storage |
| File-backed save of the same fixture | 48.4 MiB peak RSS, 217 ms | Fresh Bun process, local storage |
| Built web app after authenticated requests | 98.3 MiB RSS | Five seconds idle; excludes database |
| Worker with an empty queue | 122.5 MiB RSS | Excludes native rendering subprocesses |
| Idle worker SIGTERM | Clean exit in 23 ms | Dedicated local test database |

Reproduce the file-persistence comparison with `bun scripts/benchmark-storage.ts`. It uses a sparse synthetic file and measures the saving step only; filesystem cache/copy behavior influences timing. The idle observations have no before-change baseline. They do not establish a total-server percentage reduction or a maximum safe user count.

A real 1080×1920, 30 fps MP4 fixture passed audio, branding, frame-count and card-timing checks, including a still-image variant. That test took about 16 seconds locally; it is a correctness check, not a comparative encoder benchmark.

## Verification

- 48 focused regression tests passed across 13 files, including the real MariaDB pagination/detail query test and eight existing range tests.
- Production build passed. Login and authenticated home, content, asset and content API requests returned HTTP 200 against the built app with isolated fixtures.
- An independent code review found no actionable regressions. S3 stream behavior was exercised with SDK mocks, not a live bucket.
- The wider suite exposed five existing failures, reproduced on original revision `4c18206`: editorial headline overflow, a legacy carousel fixture missing a source image, an exact template-HTML assertion, and two obsolete caption-headline expectations. The type check has the same 14 errors and three warnings as that original revision.
- Full-suite tests ran only against `mokusocial_resource_test`, because existing worker tests delete all jobs. Never run those tests against an active application database.

The running local app remains a development server at `http://localhost:3000`; the built production server was used temporarily for validation and then stopped.
