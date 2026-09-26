# X video quality and enhancement implementation plan

Status: In progress. Source probing, quality policy, fallback selection, export encoding, and a safe existing-source refresh path are implemented. Benchmarking, comparison UI, job snapshots, and AI enhancement remain planned.

## Execution record (2026-09-15)

- Implemented structured ffprobe metadata with an ffmpeg fallback in `packages/media-processing/src/index.ts`.
- Implemented safe export-quality resolution and deterministic format ranking in `packages/media-processing/src/quality.ts`; added focused unit tests in `tests/media-quality.test.ts`.
- Added source/provider, checksum-ready probe, byte-size, and import timestamp fields to the existing `media_assets.metadata` JSON without a schema migration.
- Changed X fallback behavior so photos do not prevent video recovery, requested yt-dlp sorting/MP4 merging, and removed invented dimension/duration defaults.
- Updated worker ingestion to persist measured metadata for both direct X and adapter fallback assets.
- Updated video rendering and normalization to use validated CRF/preset settings, Lanczos scaling, square pixels, and fast-start MP4 output. Added editor controls for CRF and encoder preset.
- Added `POST /api/content/:id/media/upgrade` and a worker `forceRefresh` path that appends checksum-deduplicated downloads while preserving original assets. The editor exposes this as “Cek kualitas sumber”. Asset comparison, render-job snapshots, and full baseline benchmarking still require implementation.
- AI enhancement remains intentionally disabled and unimplemented pending an offline proof of concept and resource measurements.
- Validation: focused tests pass; generated-video probe and normalization checks pass. Existing render integration tests could not connect to MariaDB (`ECONNREFUSED 127.0.0.1:3306`). Dependency reinstall could not resolve the package registry from this environment.

## Feasibility and recommendation

Yes, there are three ways to improve the result:

| Approach | Expected benefit | Limit |
| --- | --- | --- |
| Download the best available source | More actual detail when X exposes a better version | Cannot retrieve an unavailable original upload |
| Preserve quality during rendering | Reduce additional compression loss; improve resizing | A larger frame does not itself contain more captured detail |
| Optional AI enhancement | May improve perceived sharpness of a low-resolution source | Can invent textures, distort faces/text, and introduce flicker |

Implement better source selection and controlled export quality first. Keep the original download, target the existing 1080 × 1920 reel canvas initially, and evaluate AI enhancement separately. Do not promise that a 360p video can become a true native 1080p recording. When available, an original file supplied by the creator is preferable to restoring a compressed copy.

No sample X URL or output was provided, so the findings below identify code-level opportunities, not a measured diagnosis of a particular video. Infrastructure capacity and enhancement speed remain unmeasured.

## Current implementation

- `packages/media-processing/src/index.ts`: `downloadMediaFromX()` downloads each FxTwitter `vid.url` directly. It does not enumerate or compare alternative video formats.
- yt-dlp runs only when `media.length === 0`, using `bestvideo+bestaudio/best`. A downloaded photo or one successful video prevents fallback for other missing videos. Successful FxTwitter downloads also bypass yt-dlp quality selection.
- Download metadata may fall back to invented dimensions of 1080 × 1920 and duration of 10 seconds when probing and provider fields fail. `probeMedia()` parses human-readable FFmpeg diagnostics and does not expose bitrate, frame rate, codec, or rotation.
- The yt-dlp result reader labels all recognized video containers as `video/mp4` and scans every temporary file rather than explicitly selecting completed outputs.
- `apps/worker/src/index.ts` imports X media only when the content has no assets. Existing downloads therefore need an explicit upgrade action; changing the downloader will not upgrade them automatically.
- `apps/video-renderer/src/render.ts` selects `config.mediaAssetId`, otherwise prefers the newest video. Adding enhanced assets without changing this selection could silently change future renders.
- The renderer uses libx264 with `preset=fast` and no explicit CRF. Its scale filters do not explicitly choose a resampling algorithm. Pop-culture reels force a 1080 × 1920 canvas; other branches accept configured dimensions, while several layout measurements use fixed pixel values.
- `normalizeVideo()` uses CRF 23, 30 fps, and a 1080 × 1920 default, but repository search found no callers. Updating that helper alone would not improve the current render path.

## 1. Establish a baseline and reliable metadata

Files: `packages/media-processing/src/index.ts`, `apps/worker/src/index.ts`, `packages/database/src/schema/index.ts`.

- [x] Replace video probing with structured `ffprobe` JSON. Capture actual container/MIME type, coded dimensions, rotation, duration, frame rate, video codec, pixel format, color information, audio presence, and bitrate when available.
- [x] Represent unavailable measurements as unknown. Never present fallback canvas dimensions as measured source resolution. Keep existing image probing behavior covered during the change.
- [x] Store provider, media index, source URL, import timestamp, byte count, and measured metadata in the existing asset metadata JSON. External IDs and checksums remain follow-up work.
- [ ] Build a baseline set of short clips covering low resolution, 720p/1080p, fast movement, faces, small text, portrait/landscape, silent video, and a mixed-media post. Record source and current rendered metadata plus representative frames.
- [ ] Record installed FFmpeg/ffprobe/yt-dlp versions and CPU, memory, disk, and GPU availability. Benchmark current render time and file size before setting processing budgets.

Acceptance: measured dimensions agree with ffprobe, unknown values stay unknown, and original bytes remain available for comparison.

## 2. Select the best available source per video

Files: `packages/media-processing/src/index.ts`, `packages/source-adapters/src/index.ts`, `apps/worker/src/index.ts`.

- [ ] Separate post metadata/photo retrieval from video selection. yt-dlp fallback and format sorting are implemented; per-video format discovery is follow-up work.
- [x] Define a deterministic ranking utility based on display resolution, frame rate, codec, and bitrate tie-breaker. Wiring discovery results into this utility remains follow-up work.
- [ ] Download the selected streams and merge/remux without lossy re-encoding where possible. Preserve the actual container and MIME type; perform compatibility conversion only when required.
- [ ] Track completion per external media ID/index. Retry missing videos even when photos or another video succeeded; deduplicate fallback results while preserving post order.
- [ ] Read only completed downloader outputs. Use unique temporary directories, bounded download size/duration, timeouts, retry limits, child-process error handling, and cleanup on failure. Validate remote targets and redirects under the application's existing URL-fetch policy.
- [ ] If discovery fails, retain a working fallback and report that the best available quality could not be verified. A successful download is not proof that it is the highest quality.

Acceptance: fixtures with multiple versions select the expected format; partial failures recover individual media; fallback downloads remain usable and correctly labeled.

Implementation reference: yt-dlp documents format selection, sorting, and merge behavior in its [README](https://github.com/yt-dlp/yt-dlp/blob/master/README.md).

## 3. Preserve quality through the final render

Files: `apps/video-renderer/src/render.ts`, `packages/template-engine/src/index.ts`, `packages/template-engine/src/editorial-designs.ts`, shared config validation, output update/render routes.

- [x] Add a validated export-quality setting. CRF 20 and `medium` are the current provisional defaults; visual/runtime/file-size benchmarking is still required before finalizing them.
- [x] Apply shared encoder settings across video, photo-to-video, and fallback branches. Keep H.264/AAC and yuv420p compatibility; add fast-start MP4 output.
- [x] Apply explicit Lanczos resizing to foreground media and square-pixel output. Visual ringing and rotation coverage remain follow-up validation.
- [ ] Avoid an intermediate lossy normalization encode before composition. Read the retained source and encode the final composition once for the standard path.
- [ ] Preserve timing and audio synchronization. Avoid blanket conversion to 30 fps; specify handling for variable-frame-rate inputs and unsupported color/HDR cases before enabling them.
- [ ] Keep 1080 × 1920 as the initial reel export size. Calculate enlargement against the actual foreground window, not the entire canvas: a landscape clip in a smaller window may need little or no upscaling.
- [ ] Treat 1440p/4K output as a later feature. It requires scaling typography, overlays, fixed layout coordinates, and media windows together, plus playback and destination compatibility checks. Merely increasing `width` and `height` is insufficient.

Acceptance: all reel layouts preserve composition; chosen settings improve or preserve perceived quality on the baseline clips within measured operating limits; audio stays synchronized through the end.

References: FFmpeg documents [scaling algorithms](https://ffmpeg.org/ffmpeg-scaler.html), [filters](https://ffmpeg.org/ffmpeg-filters.html), and [encoder options](https://www.ffmpeg.org/ffmpeg-all.html).

## 4. Upgrade existing content and expose clear controls

Files: `apps/web/src/routes/content/[id]/+page.svelte`, `apps/web/src/lib/components/CanvaEditor.svelte`, relevant output routes, worker/job definitions, storage and database packages.

- [x] Add a background action to check an existing source for a better version. Reuse the content process downloader with `forceRefresh`; do not re-import the whole post or overwrite edits.
- [x] Save a newly downloaded source as a new asset and checksum-deduplicate repeats. Keep originals and existing renders. A user-facing “no better version” result still needs a post-job status surface.
- [ ] Select source versus enhanced/updated asset explicitly in output config. Exclude derivatives from the implicit newest-video fallback so another output does not change unexpectedly.
- [x] Expose CRF and encoder-preset controls in the Indonesian video editor. Measured source/export size and enlargement indicators remain follow-up UI work.
- [ ] Snapshot asset ID/checksum and resolved quality settings when queuing a render, so later edits cannot change the job's intended result. Record these with the render version.
- [ ] Validate asset ownership and settings on the server. Handle queued, running, completed, unavailable, and failed states; repeated requests should reuse matching work rather than create duplicate jobs.

Acceptance: old content can be checked explicitly, existing outputs remain reproducible, and a user can return to the original source.

## 5. Evaluate optional AI enhancement

Proposed service boundary: `packages/media-processing/src/enhancement.ts`, a dedicated worker job, derivative-asset records, and an editor comparison flow.

- [ ] Run a limited offline proof of concept with a restoration model such as [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN). Verify the selected model's license, runtime dependencies, and hardware requirements. Its support for image/video restoration does not establish suitability for this application's footage.
- [ ] Test enlargement only where the source is below the required foreground size. Start with a bounded target, such as up to 2× enlargement and a 1080p-class output limit; specify exact orientation-aware pixel and duration caps after benchmarking.
- [ ] Enhance source footage before adding headlines, logos, and other overlays. Preserve timestamps, frame count where appropriate, and audio. Compare moving sequences for flicker, faces for altered features, and embedded text for invented characters.
- [ ] Use isolated execution with concurrency, memory, temporary-disk, and timeout limits. Cache by source checksum, model/version, and settings. Store a derivative under a new key and retain model provenance.
- [ ] Require an explicit user choice to use the enhanced result after comparison. Failed enhancement must leave the original render path available and expose a useful error.
- [ ] Measure processing seconds per video second, peak memory/VRAM, storage growth, and operating cost. Set rollout thresholds from these results. Do not assume a GPU or external paid service is available.

Acceptance: enable only if representative clips show a worthwhile improvement without unacceptable artifacts and within the agreed operating budget. Otherwise ship phases 1–4 and keep AI enhancement disabled.

## Verification and rollout

- Unit tests: variant ranking, unknown metadata, container/MIME matching, partial-media fallback, derivative exclusion, and validated quality settings.
- Integration tests: synthetic videos with known dimensions, rotation, frame rate, and audio; downloader fixtures; original retention; retry/idempotency; render configuration snapshots; all existing reel branches.
- Visual review: compare the source, current export, improved export, and optional enhancement at equal display sizes and during playback. Record examples of both improvements and regressions. A larger output file or resolution is not sufficient evidence of better quality.
- Use SSIM/VMAF only for appropriately aligned reference comparisons; do not treat a score against the compressed source as proof of recovered detail.
- Release source selection and metadata first, then export settings, then existing-content controls. Gate each independently and monitor download failures, render duration, file size, and storage usage. Keep AI enhancement separately disabled until its acceptance criteria pass.
- Roll back by restoring the previous selection/encoding policy and selecting original assets. Keep additive metadata and retained assets; do not require destructive data rollback.

Definition of done: new X imports select the best discoverable usable source, exports use measured quality settings, existing content can be upgraded without losing originals, and every quality claim distinguishes downloaded detail from resizing or generated enhancement.
