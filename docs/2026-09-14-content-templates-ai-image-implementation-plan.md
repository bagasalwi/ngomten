# Classic White Templates, General AI Settings, and Image Content Implementation Plan

> **For agentic workers:** Use `superpowers:executing-plans` to implement this plan task-by-task. Use `superpowers:subagent-driven-development` only if parallel agent execution is authorized. Steps use checkboxes for tracking.

**Goal:** Add multiple Classic White news variations, correctly separate the Sumopod provider from the selected AI model, and let image uploads create single-image or carousel content in the Classic White design.

**Architecture:** Keep template definitions and Classic White layout rules in the template engine, consumed by the editor and renderers. Keep AI provider configuration separate from model selection while reusing the existing chat-completions transport. Extend the current source → content → draft → render workflow for image uploads using the existing carousel slide infrastructure.

**Tech Stack:** Bun, TypeScript, SvelteKit/Svelte 5, Drizzle/MySQL, Playwright image rendering, existing FFmpeg video rendering and storage abstraction.

**Spec:** The user requirements and proposed product decisions below are the specification for this plan.

## Requirements and proposed product decisions

1. In content's **Template Berita Cepat**, provide multiple variations sharing the design of **Mokultur Classic White**.
2. Make settings describe AI generally: **Sumopod is the provider; MiniMax is a model option**, not the only supported model.
3. In `/content/new`, uploaded images can become a single-image post or carousel based on Classic White.

The following are planning assumptions, not additional user requirements:

- Add four Classic White variations: Classic, Headline First, Photo Focus, and Editorial Summary. Retain existing unrelated presets and saved outputs.
- Keep the white background, dual logos, black Inter headline, yellow `#F1FF32` badge, source credit, and official social footer across the family. Variations change composition, not brand identity.
- Use 1080×1350 for image posts and carousels; preserve 1080×1920 for existing Reels.
- Show `Gambar Tunggal` and `Carousel` when image uploads are selected. One uploaded image can seed either a single slide or an editable two-slide carousel that reuses the image. Multiple images seed one slide per image in the chosen order.
- Create editable drafts automatically; rendering and publishing remain explicit actions. Do not generate extra images or invent editorial facts.
- Keep editable model IDs, with MiniMax retained as the default model. Do not require a model-list API or assume all models support chat completions.

## Global constraints

- Prefix shell commands with `rtk`, as required by `/home/bagas/.codex/RTK.md`.
- Preserve existing content, source identity, template IDs, user edits, and the video/PDF/X/text workflows.
- Keep Indonesian UI copy consistent with existing content and settings screens.
- Use existing packages and infrastructure; no new AI SDK, image-generation dependency, or queue system is needed.
- Never return stored API keys in page data or settings responses. A blank key field preserves the existing key.
- Run integration tests against a disposable test database and storage location, never production data.
- This deliverable is a plan only; implementation, migrations, commits, and deployment are subsequent work.

## Current implementation and implications

| Area | Current behavior | Required change |
| --- | --- | --- |
| Quick templates | `CanvaEditor.svelte` has its own preset array; template-engine also defines presets | Share the Classic White definitions to prevent editor/render drift |
| Classic White | Registry entry `tmpl_mokultur_white_reels` is video-only | Add a dedicated image/carousel template without changing the old entry |
| AI settings | Provider defaults to `minimax`, endpoint defaults to `https://ai.sumopod.com/v1` | Normalize legacy provider naming and separate provider/model controls |
| AI transport | Caption engine already sends configurable model IDs to `/chat/completions` | Generalize labels and configuration, not a new integration |
| Upload | One multipart `sourceFile`; byte hash identifies the source | Add ordered image batches while preserving single-file compatibility |
| Draft preparation | Worker prepares Classic White video drafts only | Prepare Classic White image drafts idempotently |
| Carousel creation | `createOutput` always inserts four starter slides | Allow explicit initial slides for uploaded images |
| Image rendering | `renderCarousel` always uses Mokultur Editorial HTML | Dispatch by template and render Classic White correctly |
| Render routing | Carousel job versus video job | Represent single-image drafts using one carousel slide internally; route both image modes through the existing image job |

## Task 1: Define the shared Classic White family

**Files:** Create `packages/template-engine/src/classic-white.ts` and `tests/classic_white.test.ts`; modify `packages/template-engine/src/index.ts`, `packages/database/src/seed.ts`, `apps/web/src/lib/components/CanvaEditor.svelte`, and `apps/web/src/routes/templates/+page.svelte` as needed to expose the family.

**Interface:** Export `ClassicWhiteVariant`, `CLASSIC_WHITE_VARIANTS`, and `getClassicWhiteVariant(id: string)`. Keep `layoutStyle: "mokultur-white"`; add `variantId` with legacy default `classic`. Add registry ID `tmpl_mokultur_white_images`, slug `mokultur-white-images`, type `carousel`, renderer `html`, dimensions 1080×1350.

```ts
export type ClassicWhiteVariant = "classic" | "headline-first" | "photo-focus" | "editorial-summary";
export const CLASSIC_WHITE_VARIANTS = [
  { id: "classic", name: "Mokultur Classic White", mediaShare: 0.46, showSubtitle: false },
  { id: "headline-first", name: "Classic White — Headline First", mediaShare: 0.40, showSubtitle: false },
  { id: "photo-focus", name: "Classic White — Photo Focus", mediaShare: 0.56, showSubtitle: false },
  { id: "editorial-summary", name: "Classic White — Editorial Summary", mediaShare: 0.36, showSubtitle: true },
] as const;
export function getClassicWhiteVariant(id: string) {
  return CLASSIC_WHITE_VARIANTS.find((variant) => variant.id === id) ?? CLASSIC_WHITE_VARIANTS[0];
}
```

`mediaShare` is the fraction of available body height after reserving logos, footer, and credits. Headline First places category/headline before media. Other variants place media before category/headline; Editorial Summary adds a bounded summary region. This composition must be implemented, not just renamed cards.

- [ ] Add a failing unit test for registry availability, four unique variants, and legacy fallback:

```ts
import { expect, test } from "bun:test";
import { CLASSIC_WHITE_VARIANTS, getClassicWhiteVariant, templateRegistry } from "../packages/template-engine/src";
test("Classic White supports image templates and stable legacy defaults", () => {
  expect(new Set(CLASSIC_WHITE_VARIANTS.map((v) => v.id)).size).toBe(4);
  expect(getClassicWhiteVariant("old-value").id).toBe("classic");
  expect(templateRegistry.get("tmpl_mokultur_white_images")?.dimensions).toEqual({ width: 1080, height: 1350 });
  expect(templateRegistry.get("tmpl_mokultur_white_reels")?.type).toBe("video");
});
```

- [ ] Run `rtk bun test tests/classic_white.test.ts`; confirm the missing exports/registry test fails.
- [ ] Implement the definitions, exports, registry entry, and idempotent seed insertion. Give the image template `cover` and `textImage` field definitions compatible with existing slide editing: title/heading, image asset reference, badge, summary/body, and source.
- [ ] Replace only Classic White editor defaults with shared definitions. Applying a variation changes presentation fields while preserving headline, category text, source, selected media, and crop edits. Persist `variantId` and display selected state.
- [ ] Run the unit test and `rtk bun --filter web build`; review the four cards and their composition at desktop/mobile widths.
- [ ] Commit the reviewed task with message `feat: define shared Classic White template variations`.

## Task 2: Separate AI provider configuration from model selection

**Files:** Create `packages/database/src/ai-config.ts` and `tests/ai_config.test.ts`; modify `packages/database/src/settings.ts`, `packages/database/src/index.ts`, `apps/web/src/routes/settings/+page.svelte`, `apps/web/src/routes/settings/+page.server.ts`, `apps/web/src/routes/api/settings/ai/+server.ts`, and `apps/web/src/routes/api/settings/ai/test/+server.ts`.

**Interfaces:** Export pure `normalizeAiConfig(config: StoredAiConfig): StoredAiConfig` and `toPublicAiConfig(config: StoredAiConfig): Omit<StoredAiConfig, "apiKey"> & { hasApiKey: boolean }`. Keep `getAiConfig()` server-only and its return shape stable for workers.

```ts
export function normalizeAiConfig(config: StoredAiConfig): StoredAiConfig {
  const apiBaseUrl = config.apiBaseUrl.trim().replace(/\/+$/, "");
  const isSumopod = new URL(apiBaseUrl).hostname === "ai.sumopod.com";
  return {
    ...config,
    apiBaseUrl,
    provider: config.provider === "minimax" ? (isSumopod ? "sumopod" : "custom") : config.provider,
  };
}
export function toPublicAiConfig(config: StoredAiConfig) {
  const { apiKey, ...publicConfig } = config;
  return { ...publicConfig, hasApiKey: Boolean(apiKey) };
}
```

- [ ] Add failing tests asserting legacy `minimax` plus the Sumopod host becomes `sumopod`, arbitrary custom endpoints are preserved, and redacted results have no `apiKey` property. Include model IDs other than MiniMax and preservation of temperature zero.
- [ ] Run `rtk bun test tests/ai_config.test.ts` and confirm failure before implementation.
- [ ] Set the default provider to `sumopod`; retain the existing endpoint and default model. Normalize legacy records on read and persist normalized values on the next save; no schema migration is required for the JSON setting.
- [ ] Replace the misleading provider card with **Sumopod**. Keep existing compatible provider choices. Label the separate model input **Model AI** and allow arbitrary nonempty model IDs. Explain that availability depends on the configured provider/account. Do not reset an edited model on page load.
- [ ] Redact configuration in server page load, GET, and POST responses; keep an empty password field plus a saved-key indicator. Preserve the key on blank input. When the endpoint changes, require an explicitly entered key before sending a test request to that different endpoint.
- [ ] Validate known provider IDs, nonempty model, HTTP(S) endpoint, finite temperature from 0–2, and positive integer maxTokens up to the existing input's supported limit. Apply the same validation to connection testing and saving; return field-specific 400 responses. Clear request timers in `finally`.
- [ ] Run the tests and web build. Verify save/reload and test-connection responses contain no credentials and custom model IDs survive unchanged.
- [ ] Commit with message `feat: separate AI providers from model settings`.

## Task 3: Make generation and UI provider-neutral

**Files:** Modify `packages/caption-engine/src/index.ts`, `apps/worker/src/index.ts`, `apps/web/src/routes/content/[id]/+page.server.ts`, `apps/web/src/routes/content/[id]/+page.svelte`, `apps/web/src/routes/caption-profiles/+page.svelte`, and `apps/web/src/routes/dashboard/+page.svelte`; create `tests/ai_generation.test.ts`.

**Interface:** Preserve the existing `CaptionEngine.generate` and `generateWithAI` contracts, including `aiConfig.apiBase`, `model`, `apiKey`, `temperature`, `maxTokens`, and `systemPrompt`. Pass the normalized stored config through existing worker generation paths.

```ts
// Within generateWithAI: normalize the configured base before constructing the URL.
const completionUrl = `${apiBase.replace(/\/+$/, "")}/chat/completions`;
// Use completionUrl in the existing fetch; preserve the configured model in the body.
```

- [ ] Add a fetch-mocked test using `useAI: true`, a non-MiniMax model ID, and a trailing slash in `apiBase`. Assert the URL ends in exactly `/v1/chat/completions`, the JSON `model` equals the configured ID, and the bearer key is passed only in the outbound authorization header. Return a valid caption fixture and assert the existing caption normalization/disclaimer rules hold.
- [ ] Run `rtk bun test tests/ai_generation.test.ts`; confirm any URL/configuration regression is exposed.
- [ ] Remove MiniMax-specific runtime log text, headings, spinners, dashboard descriptions, and caption-profile copy. Use **AI Caption** and **Membuat caption dengan AI…**. Show the active provider/model from redacted page data when useful.
- [ ] Record provider/model on new caption generation metadata; do not relabel old captions as if the current model generated them. Use a generic label when historical metadata is absent. Preserve deterministic fallback and make fallback status distinguishable from actual AI generation.
- [ ] Run the new tests and `rtk bun test tests/core.test.ts`. Check no active UI claims every generation uses MiniMax.
- [ ] Commit with message `feat: use provider-neutral AI generation labels`.

## Task 4: Persist image upload intent and ordered source assets

**Files:** Create `packages/content-engine/src/image-content.ts` and `tests/image_upload.test.ts`; modify `packages/content-engine/src/index.ts`, `apps/web/src/routes/api/content/+server.ts`, and `apps/web/src/routes/content/new/+page.svelte`.

**Interfaces:** Extend multipart uploads with repeated `sourceFiles`, `imageMode`, and `variantId`; continue accepting legacy `sourceFile`. Export `ImageDraftIntent` and `buildImageSourceKey(files: Uint8Array[]): string` from the content engine. Persist intent in the draft output config before enqueuing processing, so retries do not depend on transient browser state.

```ts
export interface ImageDraftIntent {
  imageMode: "single" | "carousel";
  variantId: "classic" | "headline-first" | "photo-focus" | "editorial-summary";
  sourceAssetIds: string[];
}
// In the upload submit path, once the image form is valid:
for (const file of sourceFiles) form.append("sourceFiles", file);
form.set("imageMode", imageMode);
form.set("variantId", variantId);
```

- [ ] Add source-key tests: a one-image request retains `buildSourceKey`'s existing byte-hash key; identical ordered batches have the same key; changing order or bytes changes a batch key. Hash a JSON array of individual SHA-256 digests with an `upload-batch:sha256:` prefix to avoid concatenation ambiguity. Output mode/variant must not alter source identity.
- [ ] Run `rtk bun test tests/image_upload.test.ts` and confirm the new contract is missing.
- [ ] Add image selection previews, removal, keyboard-accessible ordering, output-mode controls, and variation selection. Revoke object URLs when replacing/removing files and when leaving the page. Multiple images require carousel mode; one image may use either mode.
- [ ] Proposed application limits: 10 image files, 20 MiB each, 100 MiB total; JPEG, PNG, and WebP decoded successfully server-side. Mirror these limits in the client. Reject empty/corrupt images, unknown variation/mode, and mixed image/video/PDF batches with explicit 400 messages before content creation. Preserve the single video/PDF path.
- [ ] Store each source asset through the existing storage provider. Use content ID plus digest for asset identity so the same bytes can safely occur in different content batches. Save chosen order as `sourceAssetIds`, not insertion time. Repeated submissions reopen the same content and must not overwrite edited outputs; alternate modes can be created as additional outputs explicitly from the content page.
- [ ] Only enqueue processing after assets and draft intent are durable. On partial storage/database failure, return a retryable error, clean up only newly created unreferenced files, and let retry fill missing assets without duplicates.
- [ ] Verify single-image, ordered multi-image, legacy video, invalid batch, and repeated-submit scenarios against isolated storage/database fixtures.
- [ ] Commit with message `feat: accept image uploads with output mode and ordering`.

## Task 5: Prepare editable image drafts idempotently

**Files:** Modify `packages/content-engine/src/image-content.ts`, `packages/content-engine/src/index.ts`, `apps/worker/src/index.ts`, `apps/web/src/routes/api/content/[id]/outputs/+server.ts`, and `apps/web/src/routes/content/[id]/+page.svelte`; create `tests/image_workflow.test.ts` and extend `tests/content_lifecycle.test.ts`.

**Interfaces:** Extend `createOutput` with optional `initialSlides` containing `templateSlideType`, `content`, and `styleOverrides`. When supplied, insert exactly those slides instead of the four default starters. Preserve legacy behavior when omitted. Use `type: "carousel"` internally for both image modes and `config.imageMode` for their product labels.

```ts
// Proposed config for an automatically prepared image output:
const config = {
  layoutStyle: "mokultur-white",
  variantId: intent.variantId,
  imageMode: intent.imageMode,
  sourceAssetIds: intent.sourceAssetIds,
  autoGenerated: true,
  aiSynced: false,
  aspectRatio: "4:5",
};
```

- [ ] Add integration assertions: single mode has exactly one slide; N-image carousel has exactly N slides in source order; a one-image carousel has cover and textImage slides sharing that asset; retrying CONTENT_PROCESS creates no extra output/slides.
- [ ] Run `rtk bun test tests/image_workflow.test.ts` against the test database and verify the missing draft behavior fails.
- [ ] Create the image draft using `tmpl_mokultur_white_images` and explicit initial slides. Populate headline/body from generated caption or source/context; leave unavailable attribution blank for review. Do not fabricate copyright holders or summary claims.
- [ ] Serialize initialization using a transaction that locks the content row and checks the existing auto-generated image output before insert. Insert output/slides atomically. Route upload and retry paths through this same helper to avoid concurrent duplicates.
- [ ] Update lifecycle completion to recognize image drafts as editable content. Preserve existing video-only tests. AI failure must not prevent creation or editing of the image draft.
- [ ] Guard AI synchronization per field: record auto-generated values and update only fields still matching those values. A retry must preserve manually edited headlines, slide order, media selections, and layout.
- [ ] Show a single-image editor without unnecessary slide controls; carousel mode keeps existing add/duplicate/reorder/remove controls. Prevent deleting the last slide and require at least two slides when rendering carousel mode. Save and reload all media references and overrides.
- [ ] Run image workflow and lifecycle tests, including concurrent/retried jobs and AI failure.
- [ ] Commit with message `feat: prepare Classic White image drafts automatically`.

## Task 6: Render Classic White consistently across images and video

**Files:** Create `packages/template-engine/src/classic-white-layout.ts` and `apps/image-renderer/src/templates/mokultur-white.ts`; modify `packages/template-engine/src/index.ts`, `apps/image-renderer/src/render.ts`, `apps/image-renderer/src/index.ts`, `apps/video-renderer/src/render.ts`, `apps/web/src/lib/components/CanvaEditor.svelte`, and `apps/web/src/routes/content/[id]/+page.svelte`; create `tests/classic_white_render.test.ts`.

**Interfaces:** Export `getClassicWhiteLayout(width: number, height: number, variantId: ClassicWhiteVariant)` returning named pixel rectangles `header`, `media`, `badge`, `headline`, `summary`, `source`, and `footer`, each `{ x, y, width, height }`. Export `renderClassicWhiteSlideHtml(input)` from the image template with width/height, variantId, resolved image/logo/footer URLs, headline, category, summary, source, slideNumber, and totalSlides.

```ts
// Dispatch inside renderCarousel after resolving template and slide media:
const html = output.templateId === "tmpl_mokultur_white_images"
  ? renderClassicWhiteSlideHtml(classicWhiteInput)
  : renderSlideHtml(slide.templateSlideType, editorialInput);
```

- [ ] Add tests asserting every named rectangle stays within the canvas at 1080×1350 and 1080×1920 for all four variants, footer/source do not overlap, and variants change composition. Add HTML escaping tests for headline/source and a test that absent variantId selects Classic.
- [ ] Run `rtk bun test tests/classic_white_render.test.ts` and confirm the new renderer/layout is absent.
- [ ] Implement shared layout geometry and use it in the editor, Classic White video overlay, and new image template. Preserve existing media crop/fit controls. Scale typography and spacing for portrait image dimensions rather than clipping a 9:16 page.
- [ ] Resolve slide asset IDs through database/storage ownership checks; supply render-accessible URLs or embedded data. Resolve existing official logo/footer assets independently of the browser's current route. Escape editorial text before allowing the existing limited bold syntax; do not accept arbitrary HTML.
- [ ] Select viewport, screenshot clip, and saved asset dimensions from the registered template. Wait for fonts and image decoding before capture; missing required media fails the render with a useful error. Close browser page/context and mark failure even when setup fails.
- [ ] Return one PNG for single mode and ordered PNGs for carousel mode using existing render result/storage conventions. Keep old editorial outputs on their existing renderer. Verify download labels and thumbnails distinguish single-image output.
- [ ] Render all four variants with portrait/landscape images and long Indonesian headlines. Compare editor and exported PNGs visually for matching geometry, logos, badge, line wrapping, source credit, footer, and no overflow. Check one video regression render as well.
- [ ] Commit with message `feat: render Classic White image posts and carousels`.

## Task 7: Acceptance verification and handoff

**Files:** Extend `tests/image_workflow.test.ts`, `tests/classic_white_render.test.ts`, and `tests/ai_generation.test.ts`; update this document with actual verification results during implementation.

- [ ] Run focused unit tests: `rtk bun test tests/classic_white.test.ts tests/ai_config.test.ts tests/ai_generation.test.ts tests/image_upload.test.ts tests/content_lifecycle.test.ts`.
- [ ] Run image workflow/render tests against disposable database/storage with Playwright available; then run the existing `tests/render.test.ts`, `tests/worker.test.ts`, and `tests/canva_workflow.test.ts` regression coverage with required rendering dependencies available.
- [ ] Run `rtk bun --filter web build`. Record commands, outcomes, and any environment blockers accurately; do not report unexecuted render tests as passing.
- [ ] In the browser, create a single-image draft, change its variation, edit headline/crop, reload, and export one 1080×1350 PNG.
- [ ] Create an ordered three-image carousel; reorder and edit slides, reload, and export three matching PNGs. Repeat with one source image and carousel mode to verify the two-slide draft remains editable.
- [ ] Save Sumopod with a user-selected available non-MiniMax model; verify persisted model/provider and the outgoing test/generation request. Mock provider responses in automated tests; perform a real provider call only using an explicitly configured test account.
- [ ] Reopen an existing video and old editorial carousel; verify saved layouts and rendering still work. Retry image processing after editing and confirm no duplicate drafts or lost edits.
- [ ] Review the diff for credentials, unrelated changes, and inconsistent template IDs. Commit acceptance coverage with message `test: verify Classic White content and general AI workflows`.

## Completion criteria

- Template Berita Cepat offers four visually distinct variations in the Classic White family, with consistent preview/export behavior.
- Settings identifies Sumopod as the provider, supports editable model IDs, and generation/UI no longer assumes MiniMax is always used.
- `/content/new` accepts images and creates the selected single-image or carousel draft in Classic White, preserving source order and user edits.
- Images export at 1080×1350 with correct branding and no text/media overflow; existing videos and editorial carousels remain functional.
- Repeated submissions and worker retries are safe; caption failure still leaves image content editable.
- Verification results and any unresolved environment limitations are recorded before implementation is called complete.

## Revision: reference image and pop-culture Reels designs (2026-09-15)

Implemented the reference-driven design update:

- Image #1 is now the Mokultur Classic White composition: white canvas, Mokultur logo, yellow badges, headline-first typography, bordered image, and official social footer.
- Image #2 is available as `tmpl_mokultur_spotlight_images`, with dark editorial treatment, cream typography, optional circular secondary image, attribution, and Mokultur branding.
- Three redundant Classic White Reels variations were removed from the editor preset list. Saved `variantId` values remain renderable and fall back safely to the original Classic White layout.
- Added `pop-culture-spotlight` and `culture-collage` Reels layouts. They share bounded crop controls and asset ownership checks but use different media placement, backgrounds, and headline treatments.
- `/content/new` now sends the selected image template ID and supports Classic White or Pop Culture Spotlight image drafts. Content editing exposes optional inset selection and crop controls.
- Shared browser-safe composition helpers are consumed by image rendering, Reels rendering, and editor previews. Text supports escaped `**bold**` and `*italic*` emphasis only.

Verification:

- Focused template/upload/render-contract tests: 14 passing, 0 failing, 157 assertions.
- Reference visual capture passed with Chrome available and produced samples under `/tmp/mokusocial-editorial-zwb0ee`. The sandbox-only run skips capture because Chrome exits with a restricted `SIGTRAP`.
- Existing database-backed render tests remain blocked by MySQL refusal at `127.0.0.1:3306`.
- Web build still reaches the existing SvelteKit guard failure while loading `apps/web/src/hooks.server.ts`; this is recorded as an environment/toolchain blocker rather than a template failure.

## Execution status (2026-09-14)

Implemented in the working tree:

- Shared Classic White variant definitions and a registered 1080×1350 image template.
- Sumopod provider normalization, redacted settings responses, configurable model IDs, validation, and provider-neutral generation labels/requests.
- Ordered multi-image upload handling with single-image/carousel intent, limits, basic PNG/JPEG/WebP signature validation, deterministic source asset identity, and Classic White draft slides.
- Classic White layout geometry, escaped image-slide HTML rendering, asset URL resolution, image preview/editing, and carousel minimum-slide guards.
- Worker fallback preparation for image-only content and provider/model metadata on generated captions.

Verification completed:

- `rtk proxy bun test tests/classic_white.test.ts tests/ai_config.test.ts tests/ai_generation.test.ts tests/image_upload.test.ts tests/classic_white_render.test.ts tests/content_lifecycle.test.ts` — 18 passing tests, 160 assertions.
- `rtk proxy bun test` — 31 passing tests, 4 database-backed rendering/worker failures because MySQL refused connections at `127.0.0.1:3306`.
- Package bundle checks for template-engine, database, content-engine, and caption-engine — passed.
- `rtk proxy bash -lc 'cd apps/web && bun run build'` — Svelte transformation completed, then the build stopped in the existing SvelteKit guard while loading `apps/web/src/hooks.server.ts` with “An impossible situation occurred.”
- Database-backed worker/Canva integration tests were attempted and could not run because MySQL was unavailable at `127.0.0.1:3306`.

Remaining follow-up before production release: run the database-backed image workflow/render tests with MySQL and Playwright dependencies available, resolve the SvelteKit guard failure in the local build environment, and perform the browser acceptance flows described in Task 7.
