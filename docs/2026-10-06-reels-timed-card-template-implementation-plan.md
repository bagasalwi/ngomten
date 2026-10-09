# Mokultur Reels timed card template implementation plan

Date: 2026-10-06

Status: Implemented and locally validated. See [validation results](validation/reels-timed-card-template.md).

Suggested name: **Mokultur Reels Card**.

## Outcome and confirmed requirements

Add a new video template to the existing `/content/` workflow, selectable when creating or editing a Reels output. Export at **1080 × 1920 (9:16)**. Use the supplied image as the composition reference and **Mokultur Classic White** as the reference for brand assets, typography, editable controls, saved defaults, and output handling.

The user confirmed that the card is **visible for 5 seconds from the start**, rather than appearing after a 5-second delay. Both the start time and visible duration will be configurable. The top logo stays visible throughout playback by default, including after the card disappears.

All visible elements must be customizable: background media, logo, card, badges, headline, optional subtitle, source credit, and footer branding. The output format remains fixed at 9:16; “customizable” does not require a new general-purpose video timeline or other aspect ratios.

![Reels composition reference](assets/reels-template-reference.png)

Visual authority: [supplied reference](assets/reels-template-reference.png). It is a design reference, not an export background or a source of extracted logo assets. Reuse the project's original brand assets.

## Composition and starting defaults

The composition is full-frame footage with a small centered logo near the top and a rounded white editorial card across the lower portion. Inside the card: yellow category badges, a left-aligned headline with regular and bold spans, then a compact source/footer row. After the card's time window ends, the footage and top logo continue.

These are proposed starting measurements based on the reference's proportions, to verify during implementation. Coordinates below are at the 1080 × 1920 export size; scale the entire composition uniformly in the editor.

| Element | Proposed default | Customization |
| --- | --- | --- |
| Background | Full-frame video, `cover`, scale 1, centered crop | Asset, fit mode, scale, horizontal/vertical crop or offset, fallback background color, blur for applicable fit modes |
| Logo | Existing dual Mokultur / Ngobrolin Kultur asset treatment; centered around y=110; approximately 220 px wide | Existing logo choices, custom asset, hide, width/scale, alignment, x/y offset, opacity |
| Card | White; x≈28; width≈1024; bottom inset≈245; content-driven height≈465 for the sample; radius≈48; padding≈26 | Visibility, background color/opacity, width, alignment/x offset, bottom offset, padding, radius, border and shadow |
| Badges | “Know Your Culture”, “Music”; `#F1FF32` with black text | Copy, show/hide, colors, font, size, weight, spacing, padding, radius, alignment |
| Headline | Black Inter, approximately 64 px, line height≈1.12; regular text with `**bold**` emphasis | Copy, font family from supported fonts, size, weight, emphasis, line height, letter spacing, alignment, color |
| Subtitle | Hidden | Copy, show/hide, typography, color, spacing |
| Source credit | Compact black text at the card's lower left | Copy, show/hide, typography, color, alignment |
| Footer | Existing official socials treatment at the card's lower right | Existing footer choices/custom asset/text/none, editable text, size, position, opacity and spacing |
| Card timing | Start 0 seconds; duration 5 seconds | Start, duration, or “until end”; enable/disable card |

Use a bottom-anchored, content-driven card so longer headlines grow upward. Keep a bounded maximum height and minimum readable font size. Reflow the source/footer row if necessary. Report overflow before rendering instead of silently clipping, truncating credits, or shrinking text indefinitely. Empty optional elements collapse their spacing.

Preserve Classic White's font and emphasis conventions, but resolve new values independently: its current media scale of 1.5, inset video window, centered headline, and white full-frame canvas do not match this reference. The new template needs its own defaults and layout.

Optional editor-only safe-area guides help assess logo/card placement without becoming part of the exported video. Treat guide positions as adjustable design aids, not a guarantee about every platform's interface. On mobile, scale the preview instead of changing the rendered composition.

## Timing contract

Use proposed flat config fields to fit the existing output/default system:

```ts
cardVisible: true
cardStartSeconds: 0
cardDurationSeconds: 5 // null means until the output ends
```

For output-relative playback time `t`, start `s`, duration `d`, and output length `T`:

```text
end = d is null ? T : min(T, s + d)
cardShown = cardVisible && t >= s && t < end
```

- The entire card layer disappears together, including badges, headline, subtitle, credit, and footer. The logo belongs to a separate persistent layer.
- At 30 fps, the default card is present at frame 0 and absent at frame 150. Playback and scrubbing must use the same interval semantics.
- Start is a finite number ≥0. Duration is either null or a finite number >0. Reject malformed values and unsupported ranges at both output-save and shared-default boundaries; do not rely only on input widgets.
- Shorter media clips keep the card visible until the clip ends. Card timing must not extend or shorten the underlying output or affect audio.
- Once media duration is known, block render when an enabled card starts at or beyond the output's end, with a message explaining how to fix it. Shared defaults may be saved before a particular media duration exists.
- Times refer to the final output's timeline, including any existing trim behavior, rather than wall-clock time or a source file's timestamp offset.
- Play, pause, seek, replay, and loop all recompute visibility from current playback time. Do not implement this as a one-shot `setTimeout`.
- Use an immediate show/hide transition for the first release. Additional animations can be designed later; they are not needed to satisfy the reference or timing request.

## Repository findings and implementation consequences

| Current code | Consequence for this template |
| --- | --- |
| `packages/template-engine/src/index.ts`: `NEWS_PRESETS`, `MOKULTUR_WHITE_REEL`, `TemplateRegistry` | Register a distinct preset and template identity; retain Classic White. Extend relevant preset/layout types. |
| `packages/template-engine/src/template-defaults.ts` | Add ID/slug mapping, coded defaults, allowed default fields, and validation for the new layout and controls. Existing defaults use shallow resolution; prefer flat fields unless deliberate nested merging is added. |
| `packages/database/src/seed.ts` | Add the template for fresh installations and a data migration for existing databases. Seed currently inserts absent template rows. |
| `apps/web/src/lib/components/CanvaEditor.svelte` | Integrate the preset, controls, preset application, autosave, preview, and playback timing. Existing preset application assigns individual fields, so new values need explicit coverage. |
| `apps/web/src/routes/content/[id]/+page.svelte` | Existing output creation filters active templates by output type. Ensure the new video template appears and saves the correct ID/version. |
| `apps/web/src/routes/api/outputs/[id]/render/+server.ts` | Current video requests enqueue `VIDEO_RENDER` and return `mode: "server"`. Use that existing path. |
| `apps/video-renderer/src/render.ts` | Current rendering captures a single static transparent PNG overlay, then composites it with FFmpeg. A single combined logo/card PNG cannot implement independent card timing. |
| `apps/web/src/lib/client-renderer.ts` and the older client-rendering plan | Browser rendering work exists, but current video dispatch is server-side. Do not expand this feature into a client video renderer migration. |

## Implementation steps

### 1. Define shared identity, layout, and configuration

- [x] Use proposed ID `tmpl_mokultur_reels_card`, slug/layout `mokultur-reels-card`, type `video`, renderer `html`, dimensions 1080 × 1920, and initial template version 1.
- [x] Add a browser-safe shared module such as `packages/template-engine/src/reels-card.ts`, exported from the package, for defaults, normalized config, geometry, timing, and layer HTML. Keep filesystem, database, and Playwright imports out of it.
- [x] Reuse existing field names wherever their meaning matches: `headline`, `category`, `source`, `logoType`, `customLogoUrl`, `footerType`, `customFooterUrl`, typography, and media controls. Add explicit fields for missing capabilities rather than silently reusing unrelated controls.
- [x] Define a typed field inventory covering every customization in the table. In particular, include card geometry/style, source/footer styling, logo positioning/opacity, element visibility, and timing. Make units explicit: seconds, export pixels, scale factors, or opacity 0–1.
- [x] Validate finite numbers, bounds, color formats, enum values, and owned/allowed assets. Require valid card geometry within the canvas. Escape content before interpreting supported bold spans; do not accept arbitrary HTML or CSS.
- [x] Use shared measurements and layer markup in preview and export to minimize duplicated wrapping, spacing, logo sizing, and footer logic. Wait for the same fonts and assets before measuring.

### 2. Register and persist the template

- [x] Add the template to the registry, editor preset collection, ID/slug map, seed, and a new migration using the next available migration number.
- [x] Migration is insert-if-missing and preserves saved administrator defaults on reruns. Update any migration metadata used by the repository.
- [x] Preserve precedence: built-in design defaults → stored template defaults → explicit output values. New outputs record the selected template's current version.
- [x] Extend the reusable-default whitelist and validator for timing and design fields. Keep headline/source copy, selected source media, per-output crop, and render state out of shared defaults, following current policy.
- [x] Retain the existing admin-only “save as default” flow. Output-level edits remain available through the current editor permissions. Saving defaults affects future outputs, not existing ones.
- [x] Confirm output config update endpoints validate the new fields too; extending only the admin-default validator is insufficient.
- [x] Preserve content/media when deliberately switching presets, but apply the selected template's design defaults and clear stale layout-specific effects. Update template ID/version consistently.
- [x] Audit worker output creation for assumptions about known layouts. Continue creating Classic White automatically unless a new template is explicitly selected; this feature does not change the global automatic template choice.

### 3. Add controls and a timed preview to `/content/`

- [x] Expose “Mokultur Reels Card” in the existing new-output template selector and editor preset picker. Use a representative thumbnail of this composition.
- [x] Keep the existing editor organization. Put text, badges, credit, and footer copy under content; footage and crop under media; card/logo/typography styling under style.
- [x] Add a compact “Waktu kartu” group: show-card toggle, “Mulai (detik)”, “Durasi (detik)”, and “Sampai akhir video”. Default values are 0 and 5, respectively.
- [x] Provide a visible playback clock and seek control. Initialize at 0 so the card is visible on first open. Add “Lihat kartu” to seek into the visible interval when editing while the playhead is outside it; do not override actual timeline visibility without labeling that state.
- [x] Render the full-bleed background, persistent logo, and timed card as separate layers. Apply preview scaling once to the 1080 × 1920 scene.
- [x] Connect visibility to the media playback clock, including seek/replay/loop events. Use a frame callback when available and a compatible fallback; stop callbacks/listeners on teardown. For still-image input, use an explicit preview clock matching configured output duration.
- [x] Update controls locally before debounced saving. Preserve unsaved changes on failure, show errors, and restore saved settings after reload. Do not regenerate overlay raster assets on every playback frame.
- [x] Use labeled numeric inputs alongside sliders, keyboard-operable controls, readable contrast, and mobile touch targets. Check narrow screens without horizontal overflow.

### 4. Export persistent and timed layers

- [x] Add a dedicated new-layout branch in `apps/video-renderer/src/render.ts`; keep existing template branches intact.
- [x] Capture two transparent full-size PNG layers from shared layout output: a persistent logo layer and a card layer containing all card content. Preserve true transparency outside each layer.
- [x] Composite the selected footage at full-frame size using normalized fit/crop/scale settings, then the persistent logo, then the timed card. The background must remain visible outside and after the card.
- [x] Gate the card overlay by output-relative presentation timestamps using the shared `[start, end)` contract. Ensure the FFmpeg expression excludes the end boundary; an inclusive interval can retain the card for an extra frame.
- [x] Ensure overlay inputs remain available for the entire output and do not terminate the video early. Preserve current encoding quality, audio mapping, job progress, cancellation/failure handling, and render asset activation.
- [x] Apply the same behavior to video and still-image-to-video inputs supported by the existing pipeline. In the editor, show a media placeholder before selection; reject export without usable media for this template with a clear message.
- [x] Clean up both overlay files and browser resources on success or failure. A missing custom logo, footer, or font should produce an actionable error rather than a falsely successful incomplete render.
- [x] Reuse existing rendered-file download and output lifecycle behavior. No new publishing controls or renderer service are required.

### 5. Validate the implemented feature

- [x] Unit coverage: registration, defaults, ID/version resolution, configuration persistence, validation, whitelist isolation, and legacy outputs lacking the new fields.
- [x] Timing coverage: default 0–5 seconds, custom 2–7 seconds, until-end mode, disabled card, clips shorter than 5 seconds, invalid values, and start at/beyond clip end.
- [x] Preview checks: edit every customization group, save/reload, switch presets, seek across both boundaries, pause, replay, and loop. Verify the logo remains when the card disappears.
- [x] Export a 10-second fixture at 30 fps and inspect frames 0, 149, 150, and 299. Frames 0/149 contain the card; frames 150/299 do not. Verify logo presence in all frames, 1080 × 1920 dimensions, expected duration, and unchanged audio continuity.
- [x] Export a second fixture with custom timing and styling plus one still-image fixture. Compare matched preview/export timestamps for crop, card bounds, line breaks, bold spans, colors, logos, emoji, and footer placement.
- [x] Exercise long headline/credit, multiple badges, optional elements hidden, supported font alternatives, broken assets, transparent card, and light/dark custom colors. No missing copy, overflow, or invisible render failures.
- [x] Verify new-template defaults remain isolated, admin-default behavior is unchanged, and existing Classic White/Split Editorial outputs still preview/render correctly.
- [x] Run targeted Bun tests (new template/timing tests plus relevant existing template-default and render tests), the web build, and `git diff --check`. Do not claim visual or render validation based solely on unit tests.
- [x] Record actual commands, screenshots, fixture frames, and results in `docs/validation/reels-timed-card-template.md` during implementation.

## Delivery and completion criteria

Implement in this order: shared configuration/layout → registration/migration → editor/preview → timed server composition → integration validation. Release application and worker support together with the template data migration. If rollback is needed, deactivate the new template and preserve its outputs/assets; keep a renderer capable of reading its saved configs until those outputs are handled.

Complete when a user can create this template under `/content/`, customize every listed element, preview and export a card visible for the first 5 seconds by default, change that interval, and download a matching 9:16 video with the top logo continuing afterward. Existing templates and saved outputs must retain their behavior.

Execution record: implemented the template, editor controls, shared preview/capture layout, timed MP4 composition, validation, and regression tests. Applied migration `0006_add_reels_card_template.sql` to the database and verified that a second application preserves the record. Built the web application. Subsequently restarted the running web and idle worker services to recover stale build references causing HTTP 500; verified login and authenticated content pages return HTTP 200. See the validation record for the incident and safe build procedure.

Validation uses representative customization cases and automated shared-control coverage; it is not an exhaustive manual check of every possible setting combination. The initial playback implementation uses `requestAnimationFrame` with the media playback clock, including seek events, and cancels it on teardown. Safe-area guides are editor-only; enter/exit animations remain outside the initial release.
