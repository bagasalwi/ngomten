# Mobile Content UI cleanup — typography, buttons, layout, a11y — implementation plan

Date: 2026-10-03
Status: Planning deliverable; implementation has not started.
Scope: `apps/web/src/routes/content/+page.svelte` (list), `apps/web/src/routes/content/[id]/+page.svelte` (detail/editor), `apps/web/src/routes/content/new/+page.svelte` (create). Supporting: `apps/web/src/app.css`, `apps/web/src/lib/components/Icon.svelte`.

> For Hermes: this plan is for review/execution later via `subagent-driven-development` or manual task-by-task work. No source files were modified while writing this plan — see Non-goals.

---

## Goal

Make the three Content surfaces consistent and comfortable on real phones (320–414px) without regressing the desktop layout that already exists, by:

1. Normalizing text hierarchy, wrapping, truncation, and line length so no element forces horizontal scroll and long titles/captions/URLs degrade gracefully.
2. Giving every button in these three files the same sizing contract (touch target ≥ 44px, consistent padding/font/icon gap, visible loading and disabled states) via a small set of shared utility classes, replacing one-off Tailwind strings.
3. Verifying no horizontal overflow at 320/360/390/414px while preserving the existing desktop grid/sticky behavior at 768/1280px.
4. Tightening toolbar/filter/action rows, cards, detail sections, and the two sticky/fixed elements (mobile action dock, carousel preview) for small screens.
5. Closing concrete accessibility gaps found in the real markup: a few icon-only buttons without `aria-label`, inconsistent focus-visible coverage, and touch targets smaller than 44px.

## Current context / assumptions

- Stack: SvelteKit (`apps/web`), Tailwind v4 via `@tailwindcss/vite` + `@import "tailwindcss"` in `app.css`, plus large page-scoped `<style>` blocks per route (BEM-ish class names: `content-*`, `editor-*`, `carousel-*`). This is the same pattern documented in the `mokusocial-development` and `responsive-frontend-fixes` skills.
- Design tokens already exist as CSS custom properties in `app.css` (`--dashboard-*`, `--font-mono`, `--font-body`) and are reused inside the two page `<style>` blocks. `app.css:116-118` already forces 16px inputs below 767px (prevents iOS zoom) — keep this.
- `/content/[id]/+page.svelte` is 2127 lines, mixes a page-scoped `<style>` (lines 1835–2078) with large amounts of inline Tailwind utility strings in the markup (the "Design"/outputs tab, caption tab, overview/source tabs). `/content/+page.svelte` (604 lines) and `/content/new/+page.svelte` (219 lines) are smaller and already closer to a consistent idiom.
- A `docs/2026-09-20-mobile-workflow-revamp-plan.md` exists and sets product-level direction (bottom nav, workflow restructuring, autosave contract, hiding publishing on mobile). That plan is broader and partially unimplemented; this plan is deliberately narrower — it does not touch IA/navigation/workflow logic, only typography, button consistency, responsive layout, and a11y polish on the three files named by the user. Where this plan's acceptance checks overlap with that doc (320/390 width checks, keyboard focus, reduced motion, long text wrap), reuse its language rather than inventing new criteria.
- Two existing a11y/UX conventions already in the code and worth preserving exactly as-is:
  - `:where(a, button, input[, textarea, select]):focus-visible { outline: 2px solid var(--dashboard-focus); outline-offset: 3px; }` — defined per-page (`content-page`, `editor-page`) and globally in `+layout.svelte:313`. Any new interactive element must fall under one of these selectors or get the same rule explicitly.
  - `overflow-wrap: anywhere` is already applied to `h1,h2,h3,p` inside `.content-page` and `.editor-page`. Extend the same treatment to any new truncatable text, don't reinvent it.
- There is **no local test DB** and `bun test` loads the production `.env` (`mokusocial-development` skill, confirmed by inspecting `tests/worker.test.ts`, which wipes the jobs table). Any verification in this plan must avoid `bun test` entirely for anything that touches the worker/jobs table, and must avoid mutating production data. The build (`vite build`) and a Playwright screenshot pass against the already-running `mokusocial-web` service (port 3005, read-only navigation) are the safe verification paths.
- Uncommitted working-tree change already present (not part of this plan, do not revert unintentionally): `content/[id]/+page.svelte:179` — `captionCustomNotes` default changed to `""`. Leave untouched; the plan's edits must not clobber it. Also present but unrelated: untracked `.env.bak-*`, `backups/`, `tests/caption_accuracy.test.ts`, `tests/caption_facts.test.ts` — ignore, do not stage.

## Non-goals

- No change to IA/navigation (bottom nav, Content/Create/Assets/More), workflow stage logic, autosave contract, publishing visibility, or any backend/API/worker code.
- No visual rebrand, no new component library, no CSS framework swap, no dark/light token value changes.
- No change to `CanvaEditor.svelte` or `EditorialStyleControls.svelte` internals beyond what's unavoidable if a shared button class needs a one-line class swap inside them (call this out explicitly per task if it happens; default assumption is zero changes there).
- No execution of `bun test` (root) against the worker/jobs suite, no production DB writes, no service restart, no commit/push. This plan is read-and-design only per the user's explicit instruction; implementation is a separate, later step.
- No full redesign of the Design/Caption/Details tabs' information architecture — only sizing, text, spacing, and a11y conformance within the existing structure.

## Design principles (apply uniformly across the three files)

1. **One button contract.** Every clickable "button-shaped" element (not plain text links) gets: `min-height: 2.75rem` (44px) *or* Tailwind `min-h-11`, horizontal padding that keeps a visible hit area at the smallest used font size, `display:inline-flex`/`flex`, `align-items:center`, `justify-content:center` (when it's a filled action button) or `flex-start` (toolbar/list buttons), a fixed `gap` between icon and label (`0.5rem` desktop idiom already used as `gap-2` / `0.45rem`→ `gap-[0.45rem]` in CSS; standardize on Tailwind's `gap-2` = 0.5rem for all icon+label buttons), one declared disabled style (`opacity-50` + `cursor-not-allowed`, already the dominant convention — a few spots use `0.5`, `0.55`, `0.6`, `0.65`; converge on `0.55` as the shared value since it's used most and still passes contrast checks visually at both themes), and one loading convention (spin via `animate-spin` Tailwind utility or the existing `.content-delete__loading` keyframe — do not add a third spin implementation).
2. **Icon-only buttons are always labeled.** Any button whose only content is an `Icon` or an HTML entity (`&times;`, `&uarr;`, `&darr;`) must carry `aria-label`. Visible text buttons do not need one (the text is the label).
3. **Truncate structured values, wrap prose.** IDs, URLs, filenames, and single-line titles in constrained rows use `truncate` (Tailwind) or `text-overflow:ellipsis` with `white-space:nowrap` and `min-width:0` on the flex/grid item. Multi-line prose (descriptions, captions, context) uses `overflow-wrap:anywhere` and a `max-width` tuned to ~65–75 characters per line at the given font-size (roughly `max-width: 42rem` to `62rem` depending on font-size already in use — keep existing values where they already hit this range, e.g. `.content-hero__copy { max-width: 42rem }`, `.editor-header h1 { max-width: 62rem }`).
4. **One minimum readable size for dense metadata.** `text-[9px]` is below readable size on a phone (3 instances in the detail page) and fails WCAG recommendations for body text; bump to `text-[10px]` minimum for any label/badge, and prefer `text-xs` (12px) wherever the string can carry a real word rather than a 3-letter status code.
5. **No new horizontal scrollbars.** Any element that intentionally scrolls horizontally (filmstrip, tab bar, output selector) must declare that intent with `overflow-x-auto` AND must not be the cause of `document.documentElement.scrollWidth > innerWidth` — those are different claims and both must be checked (see Test strategy).
6. **Preserve existing sticky/fixed elements' contracts.** `.editor-action-dock` (mobile bottom bar, `[id]/+page.svelte:831`, `fixed inset-x-0 bottom-0 … md:hidden`) and `.carousel-preview` (`position: sticky; top: 5rem` on desktop, `position: static` under 900px, `[id]/+page.svelte:2009,2061,2071`) are correct patterns already — this plan only adjusts spacing/typography feeding into them, not their positioning strategy.
7. **Keep theme and reduced-motion coverage.** Any new animation respects `@media (prefers-reduced-motion: reduce)` the way `.content-page` already does (`+page.svelte:600-603`); any new color must come from `--dashboard-*`/`--bg-*` tokens, not a new hardcoded hex.

## Audit findings (grounded in the files actually read)

### `apps/web/src/routes/content/+page.svelte` (list, 604 lines)

- Already in decent shape: scoped `--content-radius`, `overflow-wrap: anywhere` on headings/paragraphs (lines 317–324), a project-local focus-visible rule (333–336), a `.visually-hidden` utility (338–348), and breakpoints at 980/760/560/380px.
- Button sizing is **inconsistent between two systems**: a bespoke `.content-button` class (362–384, used for primary/quiet CTAs, already `min-height: 2.75rem`) vs. ad-hoc buttons like `.content-bulk-delete` (497, `min-height: 2.5rem`), `.content-reset` (499, `min-height: 2.5rem`), `.content-delete` (528, `min-width/height: 2.75rem` — correct), `.content-open` (526, `min-height: 2.5rem`), `.content-filter` (466, `min-height: 2.75rem` — correct), `.content-load-more button` (537, `min-height: 2.5rem`). Three different min-heights (2.5rem/2.75rem) for what are functionally the same tier of control. 2.5rem = 40px, under the 44px touch-target guideline.
- `.content-item` grid at ≤560px (589) becomes `1rem 2.25rem minmax(0,1fr)` with actions moved to their own row (590) — that's good mobile behavior already implemented. At ≤380px, `.content-filter { flex: 1 1 calc(50% - 0.35rem) }` (597) wraps filters into a 2×2 grid — also reasonable, but filter *label+count* pairs can still be tight at 320px with the longest label ("Generated" + a 2–3 digit count) — needs a real-width check, not an assumption.
- `content-item__context` (249, 522) has no `line-clamp`; a long context paragraph can push a card very tall on mobile. Not an overflow bug, but a text-hierarchy/readability one (goal says "wrapping/truncation/readable line length").
- Checkbox inputs (`content-select input`, `content-selection-bar input`, line 505-506) are native `1rem × 1rem` with no explicit padded hit area — visually ~16px, under 44px touch target, though they do sit inside a `min-height: 2.25rem`/`2rem` label (509, 504) which partially compensates. Confirm actual rendered hit area in the browser pass rather than assuming the wrapper covers it everywhere.
- Delete button inside the content item (`.content-delete`, 272-282 markup / 528 style) already has correct `aria-label` and `title` (good — matches the a11y goal). The bulk-delete and the per-item delete both use a spinning `Icon name="refresh"` tied to the shared `.content-delete__loading` animation — consistent, keep as-is.
- The "Load more" sentinel button (289, markup ~line in 270s) has no `aria-label` beyond its own text, which is fine (visible text button, rule #2 above doesn't require one).

### `apps/web/src/routes/content/new/+page.svelte` (create, 219 lines)

- Pure Tailwind utility classes, no page-scoped `<style>`. This is the **least consistent file of the three** relative to the dashboard token system — it still uses raw Tailwind `neutral-*`/`slate-*` grays and `dark:` variants instead of the `--dashboard-*` tokens the other two pages use, and the light-mode CSS overrides in `app.css:191-307` patch some of those classes globally (`.bg-white`, `dark:bg-[#12151C]`, `text-slate-400`, etc.) but not all of them consistently.
- Mode-select buttons (`new/+page.svelte:131-141`) have **no explicit min-height** — they rely on `p-4` padding alone. On a touch target audit this is likely fine in practice (p-4 = 16px all sides plus two lines of text ⇒ comfortably over 44px) but should be confirmed, not assumed, and made explicit (`min-h-11`) for consistency with the contract in principle #1.
- Submit button (`new/+page.svelte:208-216`) uses the shared `.btn-primary` class from `app.css:166-184` — good, that's the one cross-page shared button primitive that already exists. `.btn-primary` has no explicit `min-height` either (relies on `padding: 0.5rem 1rem` + font — again likely fine but unverified) and currently also lacks a global `.btn-secondary` counterpart (confirmed by grep: zero `.btn-secondary` definitions anywhere in `src/`, yet `[id]/+page.svelte` *uses* `class="btn-secondary"` nowhere — false alarm, that string does not actually appear; the detail page instead reinvents the secondary-button look inline every time, e.g. lines 1564, 1828). This is the core duplication problem principle #1 is meant to fix.
- `imageTemplateId`/`imageMode` native `<select>` elements (170, 176) are already `min-h-11` — correctly sized, use as the reference pattern for other selects.
- File input preview thumbnails grid (`grid-cols-2 sm:grid-cols-4`, line 160) is fine down to 320px (two columns of ~140px thumbnails plus gaps fits).
- The three source-mode cards (url/upload/text) use `sm:grid-cols-3` (125) which only kicks in ≥640px; below that it's a single column — correct mobile behavior already.
- No current overflow risk found in this file from static reading, but it has not been measured in-browser (see Test strategy — this file still needs the 320/360/390/414 pass because wrapping of the longer Indonesian helper copy, e.g. line 112's paragraph or line 184's template explainer, has not been visually confirmed at 320px).

### `apps/web/src/routes/content/[id]/+page.svelte` (detail/editor, 2127 lines — primary risk area)

- Page-scoped `<style>` (1835–2078) is well-organized and already dashboard-token-based, with explicit `:global()` bridges (1919-1994) that re-map legacy Tailwind utility classes (`bg-white`, `bg-neutral-50`, `text-neutral-900`, `button.bg-black`, etc.) onto the shared tokens. That means **button and text colors are already unified at the CSS layer**; the inconsistency the user is asking about is in **sizing and spacing**, which these global overrides do not touch.
- Confirmed via grep: 12 instances of `min-h-11`/`min-h-12` scattered through the file already (good instinct in parts of the code), but at least 20+ `<button>` elements have **no min-height class at all** and rely only on `py-1.5`/`py-2`/`py-2.5` + font-size, producing buttons in the ~34–38px range depending on font — under the 44px target. Concretely: the output-selector tabs (950-961, `px-3.5 py-2`), the "Add Output" button (965, `px-3 py-2`), carousel slide reorder/duplicate/delete icon buttons (1065-1071, `px-1` only — these are the smallest, likely 20-24px hit area, well under target and already icon-only so also fail principle #2 for the `&uarr;`/`&darr;`/`&times;` ones), the caption copy/edit/regenerate buttons (1433-1448, 1519-1536, 1563-1567, `py-1.5`/`py-2.5`), and the modal close `&times;` buttons (737, 1618 — 1618's publish-error dismiss has no `aria-label` at all, 737's notice-dismiss does have one).
- Confirmed icon-only buttons **missing `aria-label`**: `+page.svelte:1071` (`&times;` delete slide), `:1618` (`&times;` dismiss publish error). `:1065`/`:1068` (↑/↓ reorder) also have no `aria-label`, only a visible glyph — screen readers will announce nothing meaningful. `:1070` (`Duplikat slide`) and `:737` (`Tutup pemberitahuan`) already do this correctly — use their pattern.
- Confirmed **3 instances of `text-[9px]`** (status chips, e.g. line 960 `text-[9px] uppercase px-1.5 py-0.5` on output status, similar at ~867) — below principle #4's floor.
- `editor-header h1` (789, styled 1879) already caps at `max-width: 62rem` with `clamp(1.65rem, 3vw, 2.7rem)` — good existing pattern, no change needed, just confirm it still reads well at 320px (a 1.65rem/26px heading on a 288px content width after padding is tight but should still fit one or two lines without overflow given `overflow-wrap:anywhere`).
- `editor-header__meta` row (778) mixes a back link, a `/` separator, a monospace content ID chip, a source-type chip, and a stage badge, all `flex flex-wrap` (good) but the content-id chip (783, `font-mono text-xs … font-semibold`, no truncate/max-width) could in principle be long — confirm actual ID length in test data; if IDs are short UUIDs-with-prefix this is low risk, but it has no defensive truncate today.
- `.editor-tabs` (806) is `overflow-x-auto` by design (intentional horizontal scroll for 5 tabs) — this is correct per principle #5, not a bug, but must be re-confirmed not to also cause *page* overflow (it has its own scroll container, should be isolated, but confirm with the `scrollWidth` check).
- The mobile-only `.editor-action-dock` (831, `fixed … md:hidden`, padding-bottom reserved on `.editor-page` at 1844-1846 `calc(5.5rem + env(safe-area-inset-bottom))`) is a correctly-built sticky action bar already accounting for safe-area and avoiding content occlusion — no structural change needed, just confirm its two buttons (Download/Render, `min-h-12` — correct, and the `+` button, also `min-h-12 w-12` — correct) keep that sizing if any shared button class is introduced (don't accidentally shrink them).
- `.carousel-workspace` grid (1996-2078) correctly collapses to a single column with reordered `grid-template-areas` at ≤900px and ≤640px, and the sticky preview correctly becomes `position: static` below 900px (2061, 2071) — structurally sound, this plan only touches the slide-list button sizes and card title truncation inside it (`.carousel-slide-card__title`, already `white-space:nowrap; text-overflow:ellipsis` — correct) and the oversized `carousel-add-actions` buttons at ≤640px (2074, already `grid-template-columns: minmax(0,1fr)` — stacks to full width, correct).
- `.asset-picker__asset span` (2057) already truncates filenames correctly (`overflow:hidden; text-overflow:ellipsis; white-space:nowrap`) — good reference pattern for the content-id chip fix above.
- Native selects/inputs/textareas inside `.editor-page` are globally forced to `min-height: 2.75rem` via `:global()` (1919-1926) — already correct and consistent; only `<button>` elements are the gap.

### `apps/web/src/app.css`

- Houses the only two currently-shared button primitives: `.btn-primary` (166-184) and badge classes (148-163). There is **no `.btn-secondary`** and no shared icon-button or small-button class — every "secondary" and "icon-only" button is redefined per-page. This is the direct cause of the sizing drift documented above and the natural place to add the new shared utilities this plan introduces.
- `:where(a, button, input, textarea, select):focus-visible` (111-114) is the global fallback; both page `<style>` blocks additionally scope the same rule with a different token (`--dashboard-focus` vs `--primary-accent`) for elements inside `.content-page`/`.editor-page`. This is intentional layering (dashboard surfaces want the terracotta focus ring, not the plain black/white one) and should be preserved, not deduplicated away — flagging it so the implementer doesn't "simplify" it into a regression.
- `@media (max-width: 767px) { :where(input, textarea, select) { font-size: 16px; } }` (116-118) is correct and must survive any refactor (prevents iOS Safari auto-zoom on focus).

## Files that will change (implementation phase, not now)

- `apps/web/src/app.css` — add shared button-contract utility classes (see Task 1).
- `apps/web/src/routes/content/+page.svelte` — converge `.content-bulk-delete`, `.content-reset`, `.content-open`, `.content-load-more button` onto the new shared min-height/padding contract; add `line-clamp` to `.content-item__context`; verify filter-chip wrapping at 320px.
- `apps/web/src/routes/content/[id]/+page.svelte` — add `aria-label` to the 2 confirmed unlabeled icon buttons (slide delete `&times;`, publish-error dismiss `&times;`) and the 2 confirmed unlabeled reorder buttons (↑/↓); raise `text-[9px]` instances to `text-[10px]`; apply the shared min-height contract to the ~20 under-sized buttons listed in the audit; add defensive `truncate`/`max-width` to the content-id chip.
- `apps/web/src/routes/content/new/+page.svelte` — add explicit `min-h-11` to the three mode-select cards for consistency (behavior unchanged, just making the already-adequate hit area explicit and self-documenting).
- No changes anticipated in `Icon.svelte`, `CanvaEditor.svelte`, `EditorialPreview.svelte`, `ScaledPreview.svelte`, `EditorialStyleControls.svelte` — confirm this remains true once Task 1's utility classes are drafted; if a shared class needs to be applied inside `CanvaEditor.svelte` note it as a scope change and confirm with the user before proceeding (that component has no `<style>` block per the `mokusocial-development` skill's pitfalls section, so Tailwind classes only, which is compatible with this plan's utility-class approach).

## Ordered, bite-sized implementation tasks

Each task is scoped to 2–10 minutes of focused edit + a cheap local check. Do the CSS-utility task first since later tasks depend on the class names it introduces.

### Task 1 — Add shared button-contract utilities to `app.css`

**Objective:** Introduce one small set of reusable classes so the three Content files stop reinventing button sizing per-component.

**Files:** Modify `apps/web/src/app.css` (append after the existing `.btn-primary` block, i.e. after line 184).

**Details / code pattern:**
```css
/* Shared button sizing contract (touch target, padding, icon gap, states).
   Use alongside existing color classes (.btn-primary, .content-button--*,
   .editor-button--*) — this block owns size/spacing/gap only, never color. */
.btn-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  min-height: 2.75rem;
  padding: 0.5rem 1rem;
  border: 1px solid var(--border-strong);
  border-radius: 0.5rem;
  background: var(--bg-surface);
  color: var(--text-main);
  font-weight: 700;
  transition: all 0.15s ease;
}
.btn-secondary:hover:not(:disabled) { background: var(--bg-surface-elevated); }
.btn-secondary:disabled { opacity: 0.55; cursor: not-allowed; }

/* Compact variant for dense rows (filmstrip actions, output-selector tabs)
   where a full .btn-secondary would be too tall — still meets 44px via
   padding on the clickable element, not a shorter min-height. */
.btn-compact {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-height: 2.75rem;
  padding: 0.45rem 0.75rem;
  font-weight: 700;
}
.btn-compact:disabled { opacity: 0.55; cursor: not-allowed; }

/* Icon-only buttons (always paired with aria-label in markup) */
.btn-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2.75rem;
  min-height: 2.75rem;
  border-radius: 0.5rem;
}
.btn-icon:disabled { opacity: 0.55; cursor: not-allowed; }

/* Small icon-only buttons strictly inside an already-touch-sized parent
   control (e.g. a 44px+ card action cluster) where visually smaller glyphs
   are intentional — hit area still padded to 2.25rem minimum, never below. */
.btn-icon-sm {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2.25rem;
  min-height: 2.25rem;
  border-radius: 0.4rem;
}
.btn-icon-sm:disabled { opacity: 0.55; cursor: not-allowed; }
```
Do not add color/background here — color stays governed by the existing per-page `:global()` bridges and `.content-button--*`/`.editor-button--*` modifiers so themes keep working. These four classes are additive and compose with existing classes (`class="btn-compact bg-black text-white dark:bg-white dark:text-black"`), not a replacement for them.

**Commands / expected validation:**
```bash
cd /home/ubuntu/mokusocial/apps/web && bun run build
```
Expected: build succeeds (Tailwind v4 doesn't need these classes pre-declared since they're hand-written CSS, not `@apply`; confirm no PostCSS/Tailwind warning about duplicate selectors in the build log).

### Task 2 — `content/+page.svelte`: converge button min-heights

**Objective:** Make `.content-bulk-delete`, `.content-reset`, `.content-open`, `.content-load-more button` all 2.75rem instead of the current mixed 2.5rem/2.75rem.

**Files:** Modify `apps/web/src/routes/content/+page.svelte` (style block, lines ~497, 499, 526, 537).

**Details:** Change each `min-height: 2.5rem` to `min-height: 2.75rem` in those four selectors only (do not touch `.content-select`/`.content-selection-bar label`, which are intentionally the smaller `2.25rem`/`2rem` inline-with-checkbox treatment and are a different UI role). This is a pure CSS value change, no markup edits, no class renames — lowest-risk task in the set, good one to do and verify first.

**Expected validation:** Visual pass only (Task 10) — no logic change, so no functional test needed. Confirm `grep -n "min-height: 2.5rem" apps/web/src/routes/content/+page.svelte` returns zero matches after the edit (quick textual self-check before moving on).

### Task 3 — `content/+page.svelte`: clamp long context text in list cards

**Objective:** Prevent a long `content.context` string from making a card disproportionately tall; keep a readable, bounded excerpt instead.

**Files:** Modify `apps/web/src/routes/content/+page.svelte` (style block, `.content-item__context` rule, ~line 522).

**Details:**
```css
.content-item__context {
  margin-top: 0.35rem !important;
  color: var(--dashboard-muted);
  font-size: 0.75rem;
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
```
`-webkit-line-clamp` is supported in all evergreen mobile/desktop browsers Mokusocial targets (Chrome, Safari, Edge, Firefox 68+) despite the vendor prefix in the property name; this is the standard pragmatic line-clamp approach and does not require a JS truncation helper.

**Expected validation:** Visual pass with a seeded long context string (Task 10) — confirm exactly 2 lines render, no 3rd line leaking, no layout shift.

### Task 4 — `content/+page.svelte`: confirm/adjust 320px filter-chip wrapping

**Objective:** Verify the ≤380px `.content-filter { flex: 1 1 calc(50% - 0.35rem) }` rule doesn't clip the "Generated" label + count at 320px; adjust only if the browser pass (Task 10) shows a real problem.

**Files:** Possibly modify `apps/web/src/routes/content/+page.svelte` (style block, ~line 597), only if needed.

**Details:** This task is a *conditional* fix, not a guaranteed edit. If the 320px screenshot/measurement shows the "Generated" chip text or its count badge clipped or wrapping mid-word, apply:
```css
@media (max-width: 380px) {
  .content-filter { flex: 1 1 calc(50% - 0.35rem); font-size: 0.68rem; }
  .content-filter span { font-size: 0.56rem; padding: 0.12rem 0.2rem; }
}
```
(a small font-size step-down for the chip label/count only at the narrowest breakpoint, keeping the 2.75rem min-height untouched). If the pass shows it already fits, skip this task and record "no change needed, confirmed by measurement" in the task log.

**Expected validation:** `getBoundingClientRect()` on each `.content-filter` at 320px shows `right <= innerWidth` and the rendered text is not visually truncated (vision check on the 320px screenshot, Task 10).

### Task 5 — `content/new/+page.svelte`: make mode-card touch target explicit

**Objective:** Add `min-h-11` to the three source-mode selector buttons so their adequate-but-implicit touch target is explicit and matches principle #1, with zero visual change expected.

**Files:** Modify `apps/web/src/routes/content/new/+page.svelte` (~line 135).

**Details:** Change the button's class string from:
```
class="min-w-0 rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white {mode === option.key ? '...' : '...'}"
```
to the same string with `min-h-11` inserted after `min-w-0`:
```
class="min-w-0 min-h-11 rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white {mode === option.key ? '...' : '...'}"
```
`p-4` (16px all sides) plus two lines of text already produces well over 44px rendered height; `min-h-11` is a floor, not a visual change, so no screenshot diff is expected here — confirm that explicitly in the validation step (if the screenshot *does* show a visible height change, something else about the card's content shrank unexpectedly and needs investigation before continuing).

**Expected validation:** Screenshot diff of the create page at 390px before/after shows no visible height change in the three mode cards.

### Task 6 — `content/[id]/+page.svelte`: label the 4 confirmed unlabeled icon/glyph buttons

**Objective:** Fix the concrete a11y gaps found by audit — 2 unlabeled `&times;` buttons and 2 unlabeled `&uarr;`/`&darr;` reorder buttons.

**Files:** Modify `apps/web/src/routes/content/[id]/+page.svelte` (lines 1065, 1068, 1071, 1618).

**Details:**
- Line 1071 (delete slide `&times;`): add `aria-label="Hapus slide"` matching the Indonesian-language convention already used at line 1070 (`aria-label="Duplikat slide"`).
- Line 1065 (`&uarr;`, move slide up): add `aria-label="Pindahkan slide ke atas"`.
- Line 1068 (`&darr;`, move slide down): add `aria-label="Pindahkan slide ke bawah"`.
- Line 1618 (dismiss publish error `&times;`): add `aria-label="Tutup pemberitahuan error"` (mirrors the existing pattern at line 737, `aria-label="Tutup pemberitahuan"`).

Exact edit shape for each (example, line 1071):
```svelte
<!-- before -->
<button type="button" on:click|stopPropagation={() => handleDeleteSlide(s.id)} class="px-1 text-neutral-400 hover:text-red-500">&times;</button>
<!-- after -->
<button type="button" on:click|stopPropagation={() => handleDeleteSlide(s.id)} class="px-1 text-neutral-400 hover:text-red-500" aria-label="Hapus slide">&times;</button>
```
Apply the same pattern (append ` aria-label="..."` before the closing `>`) at 1065, 1068, 1618.

**Expected validation:** `grep -c 'aria-label' apps/web/src/routes/content/\[id\]/+page.svelte` increases by exactly 4 versus the pre-edit count. Then confirm with the browser accessibility tree (Task 10's Playwright pass can call `page.accessibility.snapshot()` or just inspect `getAttribute('aria-label')` on the four buttons by their `on:click` handler proximity) that each resolves to a non-empty string.

### Task 7 — `content/[id]/+page.svelte`: apply `.btn-compact`/`.btn-icon-sm` to under-sized buttons

**Objective:** Bring the ~20 buttons identified in the audit (output-selector tabs, Add Output, carousel reorder/duplicate/delete cluster, caption copy/edit/regenerate, modal close buttons) up to the 44px (or 36px-for-icon-sm-cluster, per principle #1's dense-row allowance) contract using the new Task 1 classes, without changing their color/text.

**Files:** Modify `apps/web/src/routes/content/[id]/+page.svelte` (markup only, the ~20 locations listed in the Audit section above: 950, 965, 1065, 1068, 1070, 1071, 1433, 1441, 1475, 1519, 1526, 1533, 1563, 1564, 1566, 1618, 1828, 1829).

**Details:** This is a repetitive, mechanical task — same shape each time: insert `btn-compact` (for the row-level action buttons: output tabs, Add Output, caption copy/edit/save/cancel, modal confirm/cancel) or `btn-icon-sm` (for the 4-button slide-action cluster: duplicate/delete/up/down, which sits inside an already-sized card and is explicitly allowed to be the smaller 36px tier per principle #1) into the existing class string, keeping every existing utility class (colors, hover states, dark: variants) untouched. Example (line 965, Add Output on the Design tab, currently no min-height):
```svelte
<!-- before -->
<button on:click={() => (showCreateOutputModal = true)} class="bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 transition-all shrink-0">
<!-- after -->
<button on:click={() => (showCreateOutputModal = true)} class="btn-compact bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold rounded-xl shrink-0">
```
Note `px-3 py-2` and `flex items-center gap-1.5` are removed because `.btn-compact` already supplies padding, flex, align, and gap — don't double up (Tailwind utility classes and the hand-written class target the same properties, so leaving both would just let the later one in the cascade win unpredictably depending on Tailwind's layer order; cleanest is to remove the now-redundant utilities). Apply the equivalent removal (drop redundant `flex items-center gap-*`, `px-*`, `py-*`, `min-h-*` utilities that `.btn-compact`/`.btn-icon-sm` now cover) at each of the ~20 sites. Do this file edit as several smaller `patch` calls (4–6 buttons per call) rather than one giant diff, to keep each change independently reviewable and to make a bad match easy to spot and retry.

**Pitfall carried over from `responsive-frontend-fixes` skill:** this file is 2127 lines; when a `patch`/`old_string` match could be ambiguous (several buttons share near-identical class strings, e.g. the three caption-tab buttons at 1519/1526/1533), include enough of the surrounding `on:click` handler text in `old_string` to guarantee a unique match, and assert the tool reports exactly one replacement.

**Expected validation:**
```bash
cd /home/ubuntu/mokusocial/apps/web && bun run build
```
Expected: build succeeds, no "unused CSS selector" concerns (Tailwind v4 JIT only emits classes it finds referenced, removing utility classes from markup just means they're no longer generated — harmless). Then the Task 10 browser pass measures actual rendered heights of a sample of the ~20 buttons (`getBoundingClientRect().height`) and confirms each is ≥44px (`.btn-compact`) or ≥36px (`.btn-icon-sm`, the one allowed dense-row exception).

### Task 8 — `content/[id]/+page.svelte`: raise `text-[9px]` to `text-[10px]`

**Objective:** Remove the 3 confirmed sub-10px text instances.

**Files:** Modify `apps/web/src/routes/content/[id]/+page.svelte` (the 3 confirmed `text-[9px]` sites, including line 960 and the similar one near line 867).

**Details:** Straight find/replace of the literal string `text-[9px]` → `text-[10px]` at each of the 3 sites (not a blanket `replace_all` across the file in case the string appears somewhere unrelated — confirm each site is a status/label chip before replacing). Re-run the grep from the audit to get exact current line numbers immediately before editing, since earlier tasks in this list may have shifted line numbers:
```bash
grep -n 'text-\[9px\]' apps/web/src/routes/content/\[id\]/+page.svelte
```

**Expected validation:** Same grep returns zero matches after the edit. Visual check that the slightly larger chip text still fits its padding box (it will — 1px difference at this scale is not layout-breaking, but confirm in the Task 10 screenshot anyway since it touches a dense row).

### Task 9 — `content/[id]/+page.svelte`: defensive truncation on the content-id chip

**Objective:** Make the header's monospace content-ID chip resilient to an unexpectedly long ID instead of relying on it happening to be short today.

**Files:** Modify `apps/web/src/routes/content/[id]/+page.svelte` (~line 783).

**Details:**
```svelte
<!-- before -->
<span class="text-xs font-mono text-neutral-500 dark:text-neutral-400 font-semibold">{content.id}</span>
<!-- after -->
<span class="text-xs font-mono text-neutral-500 dark:text-neutral-400 font-semibold truncate max-w-[9rem] sm:max-w-none" title={content.id}>{content.id}</span>
```
`max-w-[9rem]` only on mobile (removed at `sm:`) because this chip sits in a `flex flex-wrap` row (778) that already wraps gracefully on desktop where width is less constrained; the `title` attribute gives a hover/long-press affordance to see the full ID without needing the full string visible inline. The parent `editor-header__meta` already has `flex flex-wrap` so adding `min-w-0` isn't needed on the span itself as long as the span has its own `max-w`.

**Expected validation:** Visual check at 320–414px that the meta row (back link, `/`, ID chip, source-type chip, stage badge) wraps cleanly with no chip overflowing its row.

### Task 10 — Browser verification pass (320/360/390/414/768/1280px)

**Objective:** Get real measurements and screenshots proving no horizontal overflow on mobile and no desktop regression, per the `responsive-frontend-fixes` skill's authenticated-screenshot-qa reference.

**Pre-requisite:** `mokusocial-web` systemd service already running on port 3005 (confirm with `systemctl --user is-active mokusocial-web` — read-only check, no restart). This plan does not rebuild/restart the live service; verification should run against a throwaway `vite preview`/`vite dev` instance on a different port fed by the same `.env`, OR — if the user explicitly approves — against the already-built live service purely for navigation (GET requests only, no state-mutating actions). Default to the throwaway dev server to avoid any interaction with the production process; ask before using the live one.

**Steps:**
1. Start an isolated dev server on a non-conflicting port, separate from the live `:3005` service:
   ```bash
   cd /home/ubuntu/mokusocial/apps/web && timeout 580 bun run dev -- --port 3010 &
   ```
   (background it properly with the `terminal` tool's `background=true` + `notify_on_complete=true` rather than a literal `&`, per tool guidance; shown here as shell for readability only.)
2. Mint a short-lived session token following `references/authenticated-screenshot-qa.md` in the `responsive-frontend-fixes` skill (read `src/hooks.server.ts` for the exact cookie name/payload shape used by this app before assuming it matches the skill's generic example verbatim).
3. For each width in `[320, 360, 390, 414, 768, 1280]`:
   - Navigate Playwright to `/content`, `/content/<existing-id>`, `/content/new` at that viewport.
   - Screenshot (viewport + full-page) each page at each width — 18 screenshots total minimum, saved under e.g. `/tmp/mobile-content-qa/<page>-<width>.png`.
   - Run the overflow-measurement snippet from the skill reference (`documentElement.scrollWidth` vs `innerWidth`) and the "offending elements" enumerator on each page/width combination.
   - On `/content/[id]`, additionally `scrollIntoView()` the `.carousel-preview` (if an existing carousel output is open) before measuring, since sticky elements report stale rects pre-scroll (documented pitfall in the skill).
4. Run the four aria-label buttons from Task 6 through `page.getAttribute('aria-label')` to confirm non-null.
5. Sample 4–6 of the Task 7 buttons and confirm `getBoundingClientRect().height >= 44` (or `>= 36` for the `.btn-icon-sm` cluster).
6. Toggle `prefers-reduced-motion: reduce` (Playwright `page.emulateMedia`) and confirm no residual animation on the buttons/alerts touched by this plan.
7. Tab through each page with keyboard only (`page.keyboard.press('Tab')` in a loop) and screenshot focus state at 2–3 stops per page to visually confirm the focus ring (`--dashboard-focus`/`--dashboard-accent`) is visible against both light and dark `data-theme`.
8. View all screenshots with `vision_analyze`, asking specifically: "List any element whose right edge appears to extend past the viewport, any text that appears clipped or overlapping, and whether the mobile action dock / sticky preview is visibly correct." Cross-check any claimed defect against the numeric `scrollWidth`/`getBoundingClientRect` data before accepting it (per the skill's "report honestly" section — vision over-reports phantom overflow from scrollbars).
9. Kill the dev server; delete the minted token file and any temp DB credential file created for minting, per the skill's cleanup step.

**Expected validation / acceptance for this task specifically:** zero pages/widths show `scrollWidth > innerWidth`; zero screenshots show visually clipped text in the areas touched by Tasks 2–9; all sampled buttons measure at or above their target height; focus rings visible at every sampled tab stop in both themes.

### Task 11 (optional, do only if time remains) — Build + lightweight regression note

**Objective:** Final full build check plus a written note of what automated testing was deliberately skipped and why.

**Commands:**
```bash
cd /home/ubuntu/mokusocial/apps/web && timeout 550 bun run build
```
Expected: build succeeds with no new TypeScript/Svelte errors introduced by Tasks 2–9 (compare error count against a clean-tree baseline build run once before starting Task 2, so any new error is attributable to this plan's edits).

Do **not** run root `bun test` (loads prod `.env`, `tests/worker.test.ts` wipes the jobs table — this is explicitly out of scope per Current context/assumptions). If a reviewer wants worker/content-engine logic covered, that requires first standing up a disposable test database and env file, which is a separate, larger piece of work outside this plan's scope — flag it as a follow-up, don't attempt it inline here.

## Safe test strategy summary

- **Allowed:** `vite build` (type/compile check), a throwaway `vite dev`/`vite preview` instance on a spare port, Playwright navigation against that throwaway instance (or, with explicit user approval only, read-only GETs against the live `:3005` service), in-browser measurement (`getBoundingClientRect`, `scrollWidth`/`innerWidth`), `vision_analyze` on captured screenshots, keyboard-only navigation checks, `prefers-reduced-motion` emulation.
- **Not allowed without separate explicit approval:** root `bun test` (hits prod `.env` + wipes the jobs table via `tests/worker.test.ts`), any POST/PUT/DELETE against the live app's API routes, `systemctl --user restart mokusocial-web`/`-worker`, any `git commit`/`push`.
- **Session minting** for the authenticated Playwright pass follows the existing `responsive-frontend-fixes` skill reference, reading real credentials out of the local `.env`/DB only to mint a short-lived token (not touching user data), deleting any temp credential/token files afterward.

## Acceptance criteria

1. All four icon/glyph buttons listed in Task 6 expose a non-empty `aria-label`.
2. No button inside the three Content files measures under 44px min dimension in its primary tier, or under 36px in the explicitly-allowed dense "icon-sm" tier (carousel slide-action cluster) — confirmed by direct measurement, not visual estimate.
3. At 320, 360, 390, and 414px viewport widths, all three Content pages (list, detail with at least one carousel output open, create) report `document.documentElement.scrollWidth <= window.innerWidth` with zero exceptions, excluding intentionally horizontally-scrollable containers (`.editor-tabs`, `.carousel-slide-list`, output-selector row) which must themselves not cause the page-level overflow.
4. At 768 and 1280px, the existing desktop two-column list layout (`.content-layout`), the editor header's side-by-side arrangement, and the carousel workspace's sticky preview are visually unchanged from the pre-plan baseline screenshots (no regression).
5. No `text-[9px]` (or smaller) class remains in `content/[id]/+page.svelte`.
6. `.content-item__context` renders at most 2 lines in the list view regardless of input length, with no layout shift or clipped partial line.
7. The three mode-select cards and all primary/secondary action buttons expose a visible, correctly-colored focus ring when tabbed to, in both light and dark themes, matching the already-defined `--dashboard-focus`/`--primary-accent` tokens (no new token introduced).
8. `vite build` succeeds with no new errors relative to the pre-plan baseline.
9. No change to `tests/worker.test.ts` behavior, no production data mutation, no service restart, no git commit, performed in the course of verification.

## Risks / tradeoffs

- **Line-clamp (Task 3) hides information.** A long context string is now truncated visually; users who need the full text must open the item. This matches the goal's "readable line length" instruction but is a deliberate information-density tradeoff — flag to the user as a confirmable choice rather than assuming silently.
- **Removing redundant Tailwind utilities when adding `.btn-compact`/`.btn-icon-sm` (Task 7) touches ~20 button class strings across a 2000+ line file.** Even with careful unique-match patches, this is the highest-churn task in the plan and the one most likely to need a second verification pass. Mitigate by small batched patches (4–6 buttons each) and a build check after every batch, not one at the end.
- **`.btn-icon-sm`'s 36px floor is below the strict 44px WCAG 2.5.5 "AAA" target** (it meets the more commonly adopted 24px AA minimum with margin). This is a deliberate choice for the already-dense slide-action cluster, consistent with how the existing codebase treats that cluster (`px-1`-only today, so 36px is already a substantial improvement) — not a regression, but worth stating plainly rather than implying full AAA conformance.
- **Testing against a throwaway dev server on a spare port avoids touching production, but means the verification pass is not against the exact build users see** until Tasks are actually deployed. `vite dev` and `vite build`+serve can differ subtly (dev doesn't minify, HMR overhead). If the user wants build-accurate verification, a `vite build && vite preview --port 3010` pass is a stronger (but slightly slower) alternative to `vite dev`; this plan defaults to `dev` for iteration speed and only recommends `preview` for the final acceptance pass.
- **No automated regression test is added for any of these changes** because the project's existing test suite is unsafe to run against production data and there's no scoped component/unit test harness for Svelte markup in this repo today. Acceptance rests entirely on the manual browser-measurement pass (Task 10). If recurring regressions in this area are a concern, a follow-up (outside this plan) would be worth proposing: a disposable test DB + env, enabling safe use of `bun test` for this surface.

## Rollout / revert

- **Rollout:** Implement Tasks 1–9 in order (Task 1 first since later tasks reference its classes), build after each file's edits, run Task 10's browser pass after all markup/CSS tasks are done (one consolidated verification pass is more efficient than one per task, except Task 2/3/5 which are low-risk enough to spot-check individually if preferred). No restart of `mokusocial-web`/`mokusocial-worker` is required by this plan's scope (pure frontend markup/CSS, no server-side template-engine or renderer changes) — but the live service will not actually serve the new build until it's rebuilt and restarted, which is a separate step the user must explicitly approve, consistent with the instruction not to restart services as part of this task.
- **Revert:** Every task is scoped to one or two files with a small, independently-reviewable diff (CSS value changes, class string edits, `aria-label` additions). `git diff` per file after each task makes a targeted `git checkout -- <file>` sufficient to revert any single task without affecting the others. No schema, data, or config changes are introduced, so revert is purely a source-tree operation.

## Open questions for Lord Bagas

1. Is the throwaway `vite dev` instance on a spare port acceptable for the verification pass, or would you rather I use the already-running `:3005` live service for read-only navigation (still no restart, no writes)?
2. For Task 3's line-clamp on list-card context text — 2 lines is my default; is that the right amount, or would you prefer 1 or 3?
3. Do you want the `.btn-compact`/`.btn-icon-sm` classes added to `app.css` now as part of implementation, or would you rather they live closer to the dashboard tokens (e.g. a new small `dashboard-buttons.css` partial) to keep `app.css` from growing further? Current plan assumes appending to `app.css` since that's where `.btn-primary` already lives.
4. Should the content-id chip's `title={content.id}` hover tooltip (Task 9) be considered sufficient on mobile (where hover doesn't exist and the native title tooltip is unreliable on touch), or do you want a tap-to-copy affordance instead? Current plan keeps scope minimal (truncate + title) and treats tap-to-copy as a separate, larger feature request if wanted.
5. Confirmed out of scope unless you say otherwise: should this pass also fix the `.content-select`/checkbox hit areas noted in the audit (currently ~16px visual, ~32–36px wrapper)? I left them alone because the goal statement is about buttons specifically, but they're the same class of problem if you want them included.
