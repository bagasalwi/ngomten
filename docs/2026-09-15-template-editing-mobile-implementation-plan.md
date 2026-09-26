# Template editing and mobile validation implementation plan

Status: Planned. This document does not implement or deploy the update.

## Outcome

Make Culture Collage and Pop Culture Spotlight editable through **Text & Copy**, including font family, size, color, and typography settings. Give every template available under **Gambar Tunggal** equivalent editing controls, including logo size and visible source/copyright credit like Reels. Validate the editor on mobile using **Impeccable** before release.

## Findings from the current code

- `apps/web/src/lib/components/CanvaEditor.svelte` already stores headline size, color, line height, letter spacing, logo scale, and source in output config. Its editorial preview passes only a subset of those values to the shared renderer.
- `packages/template-engine/src/editorial-designs.ts` defines the two pop-culture Reels and currently registers Classic White and Pop Culture Spotlight image designs. `EditorialInput` lacks typography/style overrides; `renderEditorialHtml` hardcodes fonts, colors, sizes, and logo bounds.
- `apps/web/src/routes/content/[id]/+page.svelte` implements image/slide editing and uses `EditorialPreview.svelte`. Single images use the existing slide infrastructure.
- `apps/image-renderer/src/render.ts` reads image source credit from `slide.content.source`, but does not pass general style overrides to the shared editorial renderer. `apps/video-renderer/src/render.ts` also uses that renderer for pop-culture overlays.
- Source support therefore needs a complete editing/persistence workflow, rather than a new source ingestion system.
- Impeccable is not in the available skill catalog and no local installation was found under `/root/.codex`. Its validation has not been run. Obtain the intended Impeccable package before the design-validation phase; record its version and follow its actual instructions. Do not substitute another skill and call it Impeccable.

## Scope and decisions

- Cover both named Reels and every template actually selectable for Gambar Tunggal. Inventory the picker and registry before implementation; do not assume the two `IMAGE_DESIGNS` entries exhaust all selectable templates.
- “Source like Reels” means an editable, visible `Sumber Post / Copyright` credit in the exported image, with an explicit action to apply available copyright metadata. It does not mean adding new scraping or source-import functionality.
- Preserve existing template composition, dimensions, media crop, IDs, and saved content. No new template design is required.
- Interpret “and else” as font weight, alignment, line height, letter spacing, text/background colors, category styling, source styling, and logo visibility/scale where the template contains those elements. Do not introduce freeform layer positioning in this update.
- Keep Indonesian editor labels consistent with existing screens. Unsupported elements should have no misleading controls.

## 1. Define shared styling and compatibility

Files: `packages/template-engine/src/editorial-designs.ts`, `packages/template-engine/src/index.ts`, relevant shared config types; proposed `packages/template-engine/src/editorial-style.ts`.

- [ ] Inventory all single-image template IDs, renderer branches, editable elements, and existing persistence fields. Include any legacy image-renderer paths that remain selectable.
- [ ] Define typed text styles: `fontFamily`, `fontSize`, `fontWeight`, `color`, `backgroundColor`, `lineHeight`, `letterSpacing`, and `textAlign`. Define logo scale/visibility and category/source styles separately.
- [ ] Use template-specific defaults that reproduce existing output when overrides are absent. Map existing flat Reels fields into the shared style resolver so saved edits remain effective.
- [ ] Resolve style precedence as template defaults → output overrides → slide overrides. Keep copy in existing content/config fields; do not maintain duplicate source strings in competing locations.
- [ ] Store new output styles in existing config JSON and slide styles in existing `styleOverrides` JSON after confirming their schema. No database migration is expected; reassess only if actual schema constraints require one.
- [ ] Define numeric bounds and supported font/color/alignment values centrally. Use fonts available to both browser and export runtime, including required weights; reject arbitrary CSS and untrusted font URLs.
- [ ] Preserve intentional empty text, zero spacing, and false visibility with nullish checks. Reset style should restore template defaults without deleting copy or media.

Acceptance: old records resolve to their original appearance; valid overrides resolve identically for editor, image render, and video overlay.

## 2. Make preview and exports consume the same styles

Files: `packages/template-engine/src/editorial-designs.ts`, `apps/web/src/lib/components/EditorialPreview.svelte`, `apps/image-renderer/src/render.ts`, `apps/video-renderer/src/render.ts`, and any selectable legacy image template renderer found in step 1.

- [ ] Extend renderer input with resolved styles and remove conflicting hardcoded style values for editable elements.
- [ ] Convert font sizes and spacing from the canonical canvas dimensions consistently, so a small preview represents the full-resolution export accurately.
- [ ] Apply logo scale within its reserved region, preserving aspect ratio and preventing collisions with headline/category areas.
- [ ] Define text fitting explicitly: default records retain current automatic fitting; custom size is honored unless the user enables fit-to-box. Warn on overflow instead of silently clipping edited copy.
- [ ] Ensure Culture Collage headline strips use the selected foreground/background colors and Spotlight inherits the same shared controls.
- [ ] Pass identical resolved styles to image capture and pop-culture video overlays. Wait for selected fonts before capture; ensure transparent overlays and media windows still align.
- [ ] Confirm any editable canvas background also matches the FFmpeg composition background, if that control is exposed.

Acceptance: each exposed control changes the intended element in preview and downloaded output, including source credit and logo size.

## 3. Extend Text & Copy for the two Reels

Files: `apps/web/src/lib/components/CanvaEditor.svelte`; proposed reusable style-control component under `apps/web/src/lib/components/`.

- [ ] Group controls by headline, category, source, and logo; reuse the existing Text & Copy workflow.
- [ ] Add font selection, numeric font size paired with a slider, weight, custom color with a hex input, alignment, line height, and letter spacing. Expose background color for supported text treatments.
- [ ] Connect existing controls to the shared styles rather than creating a second source of state.
- [ ] Preserve content/media when switching templates; apply only supported styles and provide an explicit reset action.
- [ ] Debounce saves, show saving/saved/error states, and prevent older responses from overwriting newer edits. Flush pending edits before starting a render.

Acceptance: edit either Reel, save, reload, and render; the same copy and styles remain visible at every stage.

## 4. Add complete single-image editing and source credit

Files: `apps/web/src/routes/content/[id]/+page.svelte`, `apps/web/src/routes/api/slides/[id]/+server.ts`, `apps/web/src/routes/api/outputs/[id]/+server.ts`, shared controls, and draft preparation where needed.

- [ ] Expose the reusable controls for every Gambar Tunggal template from the inventory, including headline font/size/color, category styling, logo scale/visibility, and source typography.
- [ ] Add a clearly labeled `Sumber Post / Copyright` input backed by `slide.content.source`. Show actual available copyright metadata with an explicit apply action; never invent attribution or replace a user's saved source on load.
- [ ] For new drafts, seed source only from verified existing content metadata when available; otherwise leave it empty. Preserve an intentionally cleared source after reload.
- [ ] Persist text and style overrides together through the existing slide API, preserving unrelated slide content. Validate updates server-side using the shared style contract and existing ownership checks.
- [ ] Keep single-image output as one slide, preserving image selection, crop, and inset settings. Ensure shared changes do not regress carousel editing or apply one slide's style to every slide unintentionally.
- [ ] Display source credit in the same semantic role as Reels, using the image template's own safe area rather than copying Reels coordinates.

Acceptance: each selectable single-image template supports edit → save → reload → image export with matching source, typography, color, and logo settings.

## 5. Mobile design validation with Impeccable

Prerequisite: make the intended Impeccable skill/plugin available, read its instructions, and record the exact version and validation workflow. Other implementation preparation can proceed while this dependency is unresolved, but mobile design sign-off must remain pending.

- [ ] Run Impeccable's applicable design/accessibility/responsive review on the existing editor before changing layout. Record findings and use them to guide the control layout.
- [ ] On narrow screens use a single-column control panel with an accessible preview toggle or collapsible preview. Keep save/render status reachable without covering inputs or the software keyboard.
- [ ] Group advanced typography settings in expandable sections; retain visible labels, current values, and reset actions. Color choice must also work through text input, not color swatches alone.
- [ ] Validate at 320, 375, 390, 430, 768, and 1280 CSS-pixel widths, plus phone landscape. Check real mobile browser behavior when available; label emulation-only evidence honestly.
- [ ] Verify no page-level horizontal scrolling, clipped controls, inaccessible dialogs, or competing scroll traps. Use at least 44×44 CSS-pixel primary touch targets and adequate spacing.
- [ ] Verify keyboard navigation, visible focus, accessible control names, light/dark themes, and readable editor contrast. Warn about low-contrast user-selected output colors without silently overwriting them.
- [ ] Exercise long Indonesian headlines and source credits, largest supported fonts, missing media, save errors, rapid edits, keyboard-open layouts, and preview orientation changes.
- [ ] Run Impeccable again on the completed UI. Fix blocking findings and document remaining issues with severity, screenshots, viewport, and reproduction steps in `docs/validation/template-editing-mobile.md`.

Acceptance: Impeccable review is actually completed, blocking mobile/accessibility findings are resolved, and evidence covers both Reels and every single-image template. Missing Impeccable means validation is incomplete, not passed.

## 6. Verification and release checklist

- [ ] Extend `tests/pop_culture_templates.test.ts` and `tests/editorial_visual.test.ts`; add focused style-resolution tests for defaults, legacy mapping, bounds, explicit empty values, and slide/output precedence.
- [ ] Test API save/reload of copy and styles, invalid style rejection, and preservation of unrelated fields using isolated fixtures.
- [ ] Add browser coverage for changing font, size, color, logo size, and source; wait for save, reload, and compare preview against exported images and representative Reels frames. Include font loading and long-text overflow.
- [ ] Cover every selectable Gambar Tunggal template and both named Reels. Include legacy saved outputs and an unaffected existing Reel/carousel regression case.
- [ ] Run relevant Bun tests and `rtk bun run build`. Use disposable test data/storage for render checks.
- [ ] Attach mobile screenshots, export comparisons, commands/results, and the Impeccable report to the validation document. Do not claim tests or audits have passed before execution.
- [ ] Release only after persistence, export parity, and mobile validation pass. Deployment is a later implementation step, not part of this planning request.

Implementation order: shared style contract → preview/export support → Reels controls → single-image controls/source → Impeccable mobile review and fixes → regression verification.

Rollback: retain previous application artifacts and preserve new optional JSON fields. Confirm older code safely ignores them; rollback should not delete saved user edits.
