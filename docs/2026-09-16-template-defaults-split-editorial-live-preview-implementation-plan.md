# Template defaults, Split Editorial card color, and live badge preview implementation plan

Status: Implemented and locally validated on 2026-09-16.

Implementation summary: shared template default resolution, database migration `0003_update_template_design_defaults.sql`, administrator-only default saving, Split Editorial card color editing, template ID/version synchronization, worker/render parity, and reactive live badge previews are now in place. Validation results are recorded in [template-defaults-split-editorial-live-preview.md](validation/template-defaults-split-editorial-live-preview.md).

## Outcome

Update the built-in video defaults:

| Template | Default settings |
| --- | --- |
| Mokultur Classic White | Headline letter spacing `-3.0px`; video/media scale `150%` (`1.5`) |
| Split Editorial | Headline size `60px`; headline line height `1.05`; media treatment `Blurred Mirror` (`blur-backdrop`); media scale `140%` (`1.4`) |

Allow the Split Editorial card background color to be edited and rendered consistently in the live preview and exported video. Allow an administrator to save the active design settings as the global default for every template. Fix category badge text and style changes so they update immediately in every live-render preview.

## Product decisions and scope

- “Font 60px” is interpreted as the Split Editorial headline font size. It does not change the font family.
- “Blurred Mirror” maps to the existing `mediaFit: "blur-backdrop"` behavior.
- “Scale” maps to the existing `mediaScale` configuration and remains independent from logo and badge scale.
- “Save as default” stores design settings for the active template in the shared `templates.default_config` record. It affects newly created and newly auto-generated outputs. It does not rewrite existing outputs.
- Saving shared defaults is administrator-only because the change affects every workspace user. Editors can continue saving changes to the current output.
- Saved defaults contain reusable design settings only. Do not copy content-specific values such as headline text, subtitle text, source attribution, selected media asset, crop coordinates, AI synchronization flags, render quality, or output status into a template default.
- Template role/type, renderer, dimensions, ID, and slug cannot be changed through this control.
- The first release supports saving and replacing a default. Reset-to-built-in can be added in the same API if the UI needs recovery, but a history/version browser is outside scope.

## Current repository findings

### Defaults are duplicated

- `apps/web/src/lib/components/CanvaEditor.svelte` defines its own `presets` array and fallback values. Classic White currently uses letter spacing `-0.8` and media scale `1.0`. Split Editorial currently uses headline size `40`, line height `1.18`, `contain`, and scale `0.95`.
- `packages/template-engine/src/index.ts` defines a second `NEWS_PRESETS` collection with different Split Editorial values (`42`, `1.18`, `contain`, and `0.95`).
- `apps/worker/src/index.ts` hardcodes the auto-generated Classic White output config, including letter spacing `-0.8` and scale `1.0`.
- `apps/video-renderer/src/render.ts` contains renderer fallbacks for the same fields.
- `packages/database/src/seed.ts` creates template records whose `defaultConfig` contains dimensions only. Existing rows are not updated by the current insert-if-missing seed logic.

Changing only one location would make the editor, new outputs, worker-generated outputs, and final MP4 disagree.

### Stored defaults are not applied

- The `templates` table already has a JSON `default_config` column and a numeric `version`.
- `packages/content-engine/src/index.ts#createOutput` merges coded dimensions and `editorialOutputDefaults(...)`, but it does not read the database template row or its saved `defaultConfig`. It also records template version `1` unconditionally.
- `apps/web/src/routes/api/content/[id]/outputs/+server.ts` passes output creation to the content engine without resolving database defaults.
- Auto-generated outputs in `apps/worker/src/index.ts` bypass `contentEngine.createOutput` and construct configuration directly.
- Selecting a video preset changes `config.layoutStyle` but does not synchronize the output's `templateId`, so a Split Editorial design can remain associated with a Classic White template record.

### Split card color is hardcoded

- The Split Editorial card is `#0F172A` in `CanvaEditor.svelte` and `rgba(15, 23, 42, 0.95)` in `apps/video-renderer/src/render.ts`.
- There is no card-color key in the shared preset/config types and no conditional Split Editorial card-color control.

### Badge preview has separate update paths

- The mini badge in `CanvaEditor.svelte` always displays the literal text `Preview Badge`, even when `config.category` changes.
- Video preview branches and the shared `EditorialPreview` iframe consume badge values through different render paths.
- Carousel slide editing mutates `currentSlide.content.badge` in place and then shallowly reassigns page data. This should be replaced with an explicit immutable update so the preview receives a new value before the debounced server save finishes.
- `EditorialPreview.svelte` calls `renderEditorialHtml(input)` directly in the `srcdoc` attribute. The implementation needs an explicit reactive HTML value and a regression test proving that badge text and colors propagate into the iframe.

## 1. Centralize template identity and coded defaults

Files: `packages/template-engine/src/index.ts`, proposed `packages/template-engine/src/template-defaults.ts`, and relevant exports/tests.

- [ ] Give every editor preset an explicit database template ID, slug, layout style, type, and coded design defaults. Remove the separate hand-copied preset objects from `CanvaEditor.svelte` and build the UI list from the shared definitions.
- [ ] Define one typed design-default shape covering the reusable fields currently supported by the video editor: aspect ratio, layout style, category colors, headline typography/colors, subtitle color/visibility, media fit/scale/offset, blur intensity, logo settings, badge scale, footer settings, watermark settings, Split card color, and editorial style overrides.
- [ ] Add `cardBg` as a validated six-digit hex color. Use `#0F172A` as the Split Editorial built-in fallback.
- [ ] Set the coded Classic White defaults to `headlineLetterSpacing: -3`, `mediaScale: 1.5`.
- [ ] Set the coded Split Editorial defaults to `headlineSize: 60`, `headlineLineHeight: 1.05`, `mediaFit: "blur-backdrop"`, `mediaScale: 1.4`, and `cardBg: "#0F172A"`.
- [ ] Keep renderer fallbacks as defensive values sourced from the same shared resolver instead of repeating numeric defaults.
- [ ] Add a whitelist/sanitizer that extracts reusable design fields from an output config. Reject invalid numbers, enum values, colors, nested structures, prototype keys, and unsupported fields.

Acceptance: a unit test imports one resolver and obtains the requested values for both templates; the editor and server do not contain competing numeric defaults.

## 2. Establish the requested defaults in existing databases

Files: `packages/database/src/seed.ts` and proposed `packages/database/drizzle/0003_update_template_design_defaults.sql`.

- [ ] Update seed values for new installations so the two template rows start with dimensions plus the requested design defaults.
- [ ] Add an idempotent data migration for existing rows. Use JSON merge/set operations to update only the requested Classic White and Split Editorial keys while preserving unrelated stored configuration.
- [ ] Add the Split card fallback color during migration so preview and export have a stable value.
- [ ] Do not make routine application startup or future seed runs overwrite administrator-saved defaults.
- [ ] Document forward verification queries and rollback values. Rollback restores the previous built-in values only when the stored value still equals the migration value, preventing rollback from destroying a later administrator customization.

Acceptance: existing and newly seeded databases expose the requested values in `templates.default_config`, with all unrelated JSON keys intact.

## 3. Resolve defaults when outputs are created

Files: `packages/content-engine/src/index.ts`, `apps/web/src/routes/api/content/[id]/outputs/+server.ts`, `apps/web/src/routes/content/[id]/+page.svelte`, and `apps/worker/src/index.ts`.

- [ ] Resolve new-output configuration in this order: coded template defaults, stored database `defaultConfig`, then explicit request config. Content-specific generated fields are added afterward so saved defaults never replace the new headline, source, category copy, or selected media.
- [ ] Read the database template row by canonical ID, confirm it is active and matches the requested output type, and record its current `version` in `content_outputs.template_version`.
- [ ] Render the new-output template selector from active database templates filtered by output type. Include Classic White, Split Editorial, and every other registered video/carousel template rather than maintaining a partial option list.
- [ ] Synchronize the current output's `templateId`, `templateVersion`, and `layoutStyle` when the user deliberately applies another preset. Preserve current content and media selections while applying that template's stored design defaults.
- [ ] Update worker auto-generation to use the same resolver. Classic White auto-generated reels must receive the saved global defaults plus the newly generated headline, source, category, and asset ID.
- [ ] Preserve existing output configs exactly when opening an old output. Do not backfill or silently apply new defaults to them.

Acceptance: a manual new output and a worker-generated output both inherit the database defaults, while an existing output retains its saved values.

## 4. Add an administrator-only “Save as default” contract

Proposed files: `apps/web/src/routes/api/templates/[id]/default-config/+server.ts` and `apps/web/src/lib/server/template-defaults.ts`. Update `apps/web/src/lib/server/auth.ts` only if a reusable guard is needed.

- [ ] Add `PATCH /api/templates/:id/default-config` with body `{ config }`.
- [ ] Rehydrate the authenticated user and require the current database role to be `admin`.
- [ ] Enforce same-origin checks for the cookie-authenticated mutation.
- [ ] Load the target template, reject missing/inactive templates, sanitize the submitted design config against the shared whitelist, and merge it with protected fields already stored in `defaultConfig`, including width and height.
- [ ] Update `templates.default_config`, increment `templates.version`, and return the redacted template ID, version, and sanitized defaults. Never accept arbitrary template columns in the payload.
- [ ] Handle simultaneous saves with an atomic version increment. Return useful 400/401/403/404 responses and a generic 500 response without logging submitted content or secrets.
- [ ] Optionally support `DELETE` on the same route to restore coded defaults. If included, require a separate confirmation in the UI and increment the version.

Acceptance: an admin can replace a template's design defaults; editors and anonymous callers cannot; dimensions and template identity cannot be overwritten.

## 5. Add default controls to the editor

Files: `apps/web/src/lib/components/CanvaEditor.svelte`, `apps/web/src/routes/content/[id]/+page.svelte`, and the carousel style editor around `EditorialStyleControls.svelte`.

- [ ] Pass active template records and the signed-in user's role to the editors.
- [ ] Keep “Simpan Desain” for the current output. Add a distinct admin-only “Simpan sebagai default” action near the active template controls.
- [ ] Explain the scope in the confirmation: the saved design applies to future outputs using this template and does not alter existing outputs.
- [ ] Submit only the sanitized design subset. Disable duplicate submission, expose progress, show success with the new template version, and preserve the current editor state on failure.
- [ ] Make the action available for every active video and carousel template. For video presets, target the active preset's canonical template ID rather than the output's previous template ID.
- [ ] Use a confirmation dialog for replacement because it changes the shared workspace default. Support keyboard focus, Escape, focus restoration, 44px controls, mobile viewport height, light/dark themes, and clear error text.
- [ ] After success, update the local template/default state without reloading the entire page or resetting content-specific fields.

Acceptance: every active template exposes the action to admins, the UI clearly separates output saving from default saving, and newly created outputs use the saved values.

## 6. Make the Split Editorial card color editable

Files: `apps/web/src/lib/components/CanvaEditor.svelte`, `packages/template-engine/src/template-defaults.ts`, and `apps/video-renderer/src/render.ts`.

- [ ] Show a “Warna kartu” color input and validated hex text input only while Split Editorial is active. Reuse the existing restrained palette as optional shortcuts.
- [ ] Bind the control to `config.cardBg`, auto-save it to the current output, and include it in the reusable template-default whitelist.
- [ ] Replace the hardcoded preview card background with `config.cardBg`, keeping the existing blur, border, radius, and shadow behavior.
- [ ] Pass `cardBg` into `generateNewsOverlayHtml` and use the same color for the exported Split Editorial overlay. Convert the validated hex value to the intended opacity consistently rather than accepting raw CSS.
- [ ] Check headline, subtitle, source, and divider contrast against light and dark card choices. The editor should show a contrast warning when configured text is difficult to read, without silently changing the chosen colors.

Acceptance: changing the card color updates the live preview immediately, persists after reload, and matches a rendered MP4 frame.

## 7. Fix badge updates in live render previews

Files: `apps/web/src/lib/components/CanvaEditor.svelte`, `apps/web/src/lib/components/EditorialPreview.svelte`, and `apps/web/src/routes/content/[id]/+page.svelte`.

- [ ] Replace the literal mini-preview text `Preview Badge` with the first nonempty category token, using the renderer's fallback only when the input is empty.
- [ ] Ensure badge text, background color, text color, and badge scale all come from the same live `config` object used by rendering.
- [ ] In `EditorialPreview.svelte`, compute preview HTML reactively when any input field changes. Confirm the iframe `srcdoc` is replaced without requiring save, reload, tab switching, or render.
- [ ] For carousel slides, update `data.slides` immutably before starting the persistence request so `currentSlide`, the input controls, and `EditorialPreview` receive the new badge value in the same browser frame.
- [ ] Debounce network writes independently from visual state. A failed save should show an error and retain the unsaved visual edit for correction instead of making the preview appear frozen.
- [ ] Keep badge parsing consistent across editor, browser-safe template renderer, image renderer, and video renderer, including comma/slash separation, whitespace trimming, empty tokens, and the supported badge count.

Acceptance: typing a badge or changing its colors/scale updates the mini preview and Live Render Preview before the API request completes; reload shows the persisted value; image/video output matches.

## 8. Validation

- [ ] Add unit tests for coded defaults, database override precedence, design-field sanitization, card-color validation, protected-field removal, template versioning, and legacy configs missing the new fields.
- [ ] Add API tests for admin save, editor/anonymous rejection, same-origin enforcement, invalid template/type/config, preserved dimensions, and concurrent version increments.
- [ ] Add output-creation tests proving stored defaults apply to manual and worker-generated outputs and explicit content fields win over reusable defaults.
- [ ] Add browser coverage that types category text and changes badge colors/scale, then asserts the mini badge and `EditorialPreview` iframe update immediately.
- [ ] In the browser, save distinct defaults for two templates, create one new output from each, and confirm the defaults remain isolated by canonical template ID.
- [ ] Verify Classic White shows `-3.0px` and `150%` on a new output. Verify Split Editorial shows `60px`, `1.05`, Blurred Mirror, `140%`, and the default card color.
- [ ] Render short MP4 fixtures for both templates and compare representative frames with their live previews for headline spacing/size, media scale/fit, badge styling, and Split card color.
- [ ] Confirm existing outputs are unchanged before a user applies a preset or edits them.
- [ ] Check the controls and confirmation dialog at 390px and desktop widths in light/dark themes, with keyboard-only navigation and reduced motion.
- [ ] Run targeted Bun tests, the relevant render tests, `rtk bun run build`, and `rtk git diff --check`.
- [ ] Record screenshots, rendered fixtures, migration verification, commands, and results in `docs/validation/template-defaults-split-editorial-live-preview.md`.

## Rollout and rollback

Implementation order: shared definitions and validation, data migration, new-output resolution, worker resolution, save-default API, editor controls, Split card rendering, badge reactivity fix, integrated validation.

Deploy the database data migration before the application build. Build while the web service is stopped or use an atomic release directory, then restart the web and worker services together so neither process holds references to mixed build artifacts. Verify new-output creation and one render before enabling the save-default action for administrators.

Rollback the application and worker together. The data migration rollback may restore the old requested keys only when no administrator has subsequently changed them. Existing output configs remain valid because all new keys have backward-compatible renderer fallbacks.

Definition of done: new Classic White and Split Editorial outputs use the requested defaults; Split card color is editable and identical in preview/export; admins can save isolated global defaults for every active template; existing outputs stay unchanged; and badge text/style edits update every live preview immediately.
