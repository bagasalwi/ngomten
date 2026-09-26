# Client rendering implementation plan

Date: 2026-09-22  
Status: In progress. Client render attempts and carousel image export are implemented. Video WebCodecs/muxing and production rollout remain.

Execution record (2026-09-22):

- Added versioned client render manifest types and a database migration for render ownership, leases, artifact positions, active render selection, and executor metadata.
- Changed the render endpoint to create a client attempt and return its manifest instead of enqueueing server Chromium/FFmpeg work.
- Added authenticated artifact upload, heartbeat, cancel, and atomic completion endpoints with size/type/count checks and stale output detection.
- Added browser PNG rendering through the existing template HTML in an isolated iframe and canvas export; carousel artifacts upload one slide at a time.
- Changed download and publishing selection to use the output's active completed render.
- Added a browser-native video export path using canvas capture and `MediaRecorder`; the server accepts verified MP4 or WebM artifacts. Browser support and output quality still need device fixture validation before claiming MP4 parity with the native FFmpeg renderer.
- Changed the editor flow so completed local artifacts remain in browser memory until the user chooses `Download ke perangkat` or `Upload ke Mokusocial`; upload and activation happen only after that choice.
- Web build passes. The existing browser visual tests pass. Database migration could not be applied in this environment because the configured MySQL root account has no usable password; run migration `0005_client_render_attempts.sql` with deployment credentials before enabling the client path.

## Objective and scope

Move final image, carousel, and video composition and encoding from the server to the user's browser. The server continues to authenticate users, supply source assets, store completed files, and publish them. Successful client renders must not launch server Chromium or FFmpeg or enqueue a server render job.

Interpret “client CPU” as processing on the client device. Browsers may use local GPU or codec hardware acceleration; allowing it improves the chance of acceptable video performance. Strict software-only CPU encoding would require a separate requirement and benchmark. This change removes server rendering compute, not all server resource usage: storage, transfers, validation, ingestion, caption generation, and publishing still have costs.

Include all existing template families and video branches before declaring the migration complete. Browser rendering requires an active device; unattended scheduled publishing must use a previously uploaded render. Scheduling a new render while every browser is closed cannot be supported by this architecture.

## Current implementation

| Area | Existing behavior and migration consequence |
| --- | --- |
| `apps/web/src/routes/api/outputs/[id]/render/+server.ts` | Marks the output as rendering and enqueues `CAROUSEL_RENDER` or `VIDEO_RENDER`. Replace this behavior for client mode. |
| `apps/worker/src/index.ts` | Executes `renderCarousel()` and `renderVideo()`. Client attempts must never reach these handlers. |
| `apps/image-renderer/src/render.ts` | Uses Playwright Chromium, waits for fonts/images/adaptive layout, screenshots slides, uploads PNGs, and updates database records. Move composition and PNG generation into the browser. |
| `apps/video-renderer/src/render.ts` | Captures a template overlay with Chromium and runs native FFmpeg for media composition and MP4 encoding. Includes video, photo-to-video, and no-media branches, crop/scale, blur backdrops, overlays, and audio handling. Port each branch explicitly. |
| `packages/template-engine/src/` | Contains shared editorial HTML and style logic. Extract reusable layout data instead of reimplementing config precedence independently. |
| `apps/web/src/lib/components/EditorialPreview.svelte` | Displays generated HTML inside a sandboxed iframe. A working preview is not yet an export engine. |
| `apps/web/src/routes/content/[id]/+page.svelte` | Starts server renders, polls output state, and selects a render asset. Replace orchestration and select artifacts by completed render version. |
| `packages/database/src/schema/index.ts` | Has renders and media assets, but no explicit active render pointer or attempt ownership/lease fields. Add durable attempt tracking. |
| `packages/publishing/src/index.ts` | Fetches all assets with the output ID and role `render`. Restrict this to one completed render and explicit slide order to avoid publishing mixed versions. |

These observations describe the current working tree, including existing uncommitted changes.

## Rendering architecture

```mermaid
sequenceDiagram
    participant UI as Editor
    participant API as Server API
    participant R as Browser renderer
    participant S as Storage
    UI->>API: Create attempt for saved output revision
    API-->>UI: Immutable manifest and upload limits
    UI->>R: Manifest and authenticated source assets
    R-->>UI: Preparation and render progress
    R-->>UI: PNG files or MP4
    UI->>API: Upload artifacts for attempt
    API->>S: Store under unique attempt keys
    UI->>API: Complete attempt
    API->>API: Validate files and revision; atomically activate render
    API-->>UI: Completed render and download URLs
```

Use a browser-only renderer package with no database, filesystem, Playwright, native FFmpeg, or server credentials in its dependency graph. Keep a thin coordinator in the web app and put image/video processing into dedicated Web Workers where supported. Load codecs only when needed.

For images, use a deterministic Canvas 2D scene representation shared with preview layout logic. The scene describes dimensions, text runs, resolved line breaks, fonts, crops, masks, colors, and layer order. First prototype the hardest existing template. A browser cannot directly call Playwright's page screenshot API; HTML-to-canvas libraries must not be assumed to reproduce arbitrary CSS, embedded scripts, or adaptive text layout. Any DOM capture alternative needs the same visual acceptance gate before adoption.

For video, prefer a worker pipeline that demuxes the source, decodes frames, composites the shared scene, encodes frames/audio through WebCodecs, and muxes the result into MP4. WebCodecs does not supply a container reader/writer, so select and pin a maintained demux/mux dependency during the prototype. Check actual decoder and encoder configurations, including audio, before starting; API presence alone is insufficient. [WebCodecs usage](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Using_the_WebCodecs_API)

Evaluate ffmpeg.wasm as an optional local compatibility path for unsupported codec combinations. Do not make it an automatic universal fallback: benchmark download size, memory, duration limits, and encoding speed first. Its multithreaded core requires SharedArrayBuffer security requirements; assess isolation headers against authentication popups and embedded resources before enabling them. [ffmpeg.wasm usage](https://github.com/ffmpegwasm/ffmpeg.wasm/blob/main/apps/website/docs/getting-started/usage.md)

## Phase 1: Establish feasibility and the export contract

- [ ] Inventory every registered image/video template and every currently supported export setting. Build fixtures for long headlines, multiple images, all crop modes, logos, fonts, transparent overlays, blur, rotated media, silent sources, and audio sources.
- [ ] Capture server-rendered reference images and videos, recording template versions, dimensions, frame rate, duration, codec, file size, wall time, and server CPU use. Existing CRF/preset settings do not map directly to WebCodecs bitrate controls; define and visually validate an equivalent quality policy.
- [ ] Prototype a full-resolution difficult image template and a representative 1080 × 1920 video with audio. Measure desktop and mobile render time, responsiveness, memory behavior, upload time, and failure modes.
- [ ] Define supported browser/device combinations from actual tests, including Chromium, Safari/iOS, and Firefox. Publish tested resolution, duration, and input-size limits; unsupported configurations must fail before costly work begins.
- [ ] Decide the demux/mux dependency and whether a local WASM path is viable. Record dependency versions, license considerations, and benchmark evidence in a validation document.

Exit gate: a client-generated PNG and playable H.264/AAC MP4 can be produced at required dimensions with acceptable visual results. If this fails, revise the renderer design before building the full integration. Do not silently reduce resolution or remove audio.

## Phase 2: Shared manifest and composition model

Proposed files: `packages/shared/src/rendering/`, `packages/template-engine/src/render-scene.ts`, and `packages/browser-renderer/`.

- [x] Define a versioned `RenderManifest`: attempt/output IDs, immutable input revision/hash, renderer version, template ID/version, dimensions, export settings, ordered slide IDs, fully resolved style values, and source/font/logo references with content hashes.
- [x] Build the manifest on the server from saved data. Preserve existing precedence between template defaults, output config, nested editorial style, and slide overrides. Include all source selections and crops.
- [ ] Extract pure layout functions and port legacy template helpers from the image renderer. Use the same measurements and scene description for preview and export; make text wrapping and adaptive sizing deterministic.
- [ ] Resolve fonts and media through authenticated same-origin URLs. Wait for font loading and image decoding, handle orientation, and reject unavailable assets. Ensure canvas inputs remain origin-clean; do not let the browser fetch arbitrary remote URLs supplied through template content.
- [x] Implement one-slide-at-a-time PNG export at exact template dimensions, independent of device pixel ratio. Release canvases, image bitmaps, and object URLs after each slide.

Exit gate: every image template fixture preserves text, layout, crops, and slide order. Review pixel differences with a documented tolerance for font antialiasing; clipped or missing content always fails.

## Phase 3: Durable attempts, uploads, and completion

Proposed API contract:

| Endpoint | Responsibility |
| --- | --- |
| `POST /api/outputs/:id/render` | In client mode, validate saved output and create/reuse an attempt using an idempotency key; return manifest instead of a queue job. |
| `GET /api/renders/:id` | Return authoritative attempt state and received artifacts for reconnects. |
| `POST /api/renders/:id/heartbeat` | Renew the owner lease and record throttled progress. |
| `POST /api/renders/:id` | Accept one expected artifact through a bounded, retryable upload protocol; artifact kind and slide position are sent as headers. |
| `POST /api/renders/:id/complete` | Validate the complete set and atomically activate it if its revision is still current. |
| `POST /api/renders/:id/cancel` | Cancel the attempt and reject subsequent activation. |

- [x] Add a migration for attempt executor, input revision/hash, renderer version, owner, lease expiry, progress, and terminal reason. Add `media_assets.render_id` and slide position, plus `content_outputs.active_render_id`. Use unique constraints for artifact identity within an attempt.
- [x] Use attempt states `pending`, `rendering`, `uploading`, `completed`, `failed`, `cancelled`, and `expired`. Map them to existing output/workflow states centrally; preserve the previous completed artifact set while a new attempt runs.
- [ ] Make all relevant output, slide, template, and media edits invalidate the render revision. Completion must compare and activate under a transaction/lock so a racing edit cannot activate stale artifacts.
- [x] Authorize each operation against the authenticated user's actual content access policy. Tie attempts and artifact slots to their output; generate storage keys server-side and never accept arbitrary paths.
- [x] Store uploads under immutable attempt-specific keys. Stream or chunk large files with request/body limits, per-user quotas, checksum verification, and retry deduplication. Keep partial files unpublished.
- [x] Validate actual file signatures, dimensions, artifact counts, ordered slides, duration, and required codecs. Use bounded metadata inspection; no server re-encoding or full frame decoding. Treat client metadata as untrusted.
- [x] Make completion idempotent. Update render state, artifact references, and active output pointer in one database transaction after storage validation. Clean abandoned objects separately because storage operations cannot join the database transaction.
- [ ] Expire abandoned attempts and clean partial uploads. A failed or stale attempt must never overwrite the state of a newer attempt. Define conflict behavior for two tabs: only the current authorized attempt/revision may activate.
- [ ] Backfill legacy render associations conservatively. Keep ambiguous historical artifact sets available for manual download but require a fresh render before automatic publishing.

Exit gate: duplicate requests, partial uploads, expired sessions, concurrent edits, and competing tabs cannot create a falsely completed output or publish mixed files.

## Phase 4: Browser video processing

- [ ] Implement bounded demux/decode queues and frame compositing in a worker. Use media timestamps, explicit output frame rate, and backpressure; close each `VideoFrame` and audio buffer promptly.
- [ ] Port cover, contain, blur-backdrop, crop/offset/scale, white/editorial layouts, inset imagery, and transparent overlay behavior. Reuse static overlays across frames.
- [ ] Preserve audio timing and duration. Passthrough compatible audio only where container and timeline permit; otherwise decode/resample/encode. Match existing intentional silence behavior for photo/no-media clips.
- [ ] Support source video, photo-to-video, and no-media fallback branches. Normalize rotation and validate output color, dimensions, playback, and audio/video synchronization.
- [ ] Produce MP4 with validated H.264/AAC compatibility and seekable metadata placement. Avoid real-time screen recording as the export strategy; rendering must follow the media timeline rather than display refresh or tab visibility.
- [ ] Bound encoded output buffering. Prefer a tested local temporary-file/streaming approach where supported and enforce measured size limits for in-memory paths. Release codecs and temporary files on cancellation/failure.

Exit gate: all video fixtures play and seek correctly, retain intended sound and framing, and stay within the measured device limits. Define synchronization tolerance before testing, with one output frame as the initial target.

## Phase 5: Editor, downloads, and publishing

Files: content detail page, `CanvaEditor.svelte`, browser render coordinator, `apps/web/src/lib/workflow.ts`, storage routes, and publishing package.

- [ ] Save pending edits before creating the manifest. Show distinct preparation, rendering, and uploading progress; completion means the server accepted the entire render.
- [ ] Add cancel and retry behavior. Keep the app usable while a worker runs and limit each device to one active encode initially.
- [ ] Tell users to keep the page open. Handle suspension, tab close, lost connectivity, and expired authentication without promising background completion. Resume artifact uploads when saved local files remain available; restart encoding otherwise.
- [ ] Offer a local download after successful local generation if upload fails, while leaving the server output incomplete. Publishing remains unavailable until verified upload completion.
- [ ] Select downloads and publication assets through `active_render_id`, sorted by slide position. Require the active render's revision to match current saved content before publishing or scheduling.
- [ ] Return a specific unsupported-device/codec message with a tested browser option. Never silently send a failed client render to the server.

Exit gate: image, carousel, and video can be edited, rendered locally, uploaded, downloaded, and published through the normal workflow; failed uploads cannot appear ready to publish.

## Phase 6: Rollout and retirement of server rendering

- [ ] Add an explicit render executor feature flag. During migration, use it to select controlled cohorts; record executor and renderer version for every attempt.
- [ ] Enable client images first, then photo reels, then source-video exports after their gates pass. This is rollout order, not reduced final scope.
- [ ] Drain existing server render jobs before disabling queue production. Guard legacy worker handlers against newly submitted jobs when client-only mode is active.
- [ ] After all templates and supported devices pass, remove server rendering from the normal request path. Keep a documented operator rollback flag temporarily; rollback deliberately restores server compute and must be visible in operations records.
- [ ] Remove unused server renderer dependencies only after checking their use in ingestion, metadata inspection, tests, and other workflows. Native FFmpeg may still be needed outside final rendering.

Exit gate: a full render workflow starts no server Chromium/FFmpeg rendering process and creates no render queue job. An unsupported browser reports failure without consuming server render compute.

## Verification and completion criteria

Add focused tests for manifest/style resolution, revision invalidation, scene geometry, state transitions, upload validation, authorization, idempotency, stale completion, and active-render publication selection. Extend existing rendering/template tests where appropriate. Run browser integration tests for all three output types, including network interruption, cancellation, tab reload, simultaneous edits, and partial carousel upload.

Record reference comparisons and device benchmarks in `docs/validation/client-rendering.md`. Include actual browser/device versions, fixture hashes, image differences, representative video frames, playback/seek results, audio synchronization, elapsed render/upload time, memory observations, and server CPU/process/queue evidence. Set performance limits from Phase 1 measurements rather than inventing speedup claims.

The migration is complete when every existing template and supported output branch passes its quality gate, only the current complete render can be published, interrupted attempts recover predictably, and normal rendering uses the client device for composition and encoding. Storage and bounded validation remain server responsibilities.
