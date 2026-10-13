---
name: Mokusocial
description: Editorial content workbench for Mokultur on Tabler 1.6.1 (Bootstrap 5), warm cream surfaces, one terracotta voice.
colors:
  terracotta: "#B7442B"
  terracotta-deep: "#93361F"
  on-terracotta: "#FFFFFF"
  cream-page: "#F3F0E9"
  cream-surface: "#FFFCF7"
  cream-surface-secondary: "#F8F5EF"
  sand-border: "#D8D1C5"
  sand-border-active: "#B9AE9E"
  ink: "oklch(26.86% 0 0deg)"
  ink-muted: "color-mix(in oklab, oklch(26.86% 0 0deg) 75%, transparent)"
  night-page: "#11110F"
  night-surface: "#1A1916"
  night-surface-secondary: "#211F1B"
  night-border: "#37332E"
  night-border-active: "#5A544B"
  status-generated: "oklch(54.6% 0.1724 254.2deg)"
  status-rendered: "oklch(67.38% 0.1885 145.43deg)"
  status-stale: "oklch(77.02% 0.1658 71.02deg)"
  danger: "oklch(58.29% 0.1941 25.59deg)"
  mokultur-neon: "#F1FF32"
typography:
  page-title:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.4
  title:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  section:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 750
    letterSpacing: "0.01em"
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.4286
  label:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.8125rem"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  panel: "1rem"
  pill: "100rem"
spacing:
  "1": "0.25rem"
  "2": "0.5rem"
  "3": "1rem"
  "4": "1.5rem"
  "5": "2rem"
  page-y-desktop: "1.5rem"
  page-y-phone: "1rem"
  page-y-workspace: "0.75rem"
  touch-target: "2.75rem"
components:
  button-primary:
    backgroundColor: "{colors.terracotta}"
    textColor: "{colors.on-terracotta}"
    rounded: "{rounded.md}"
    height: "2.5rem"
  button-secondary:
    backgroundColor: "{colors.cream-surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
  button-success-download:
    backgroundColor: "{colors.status-rendered}"
    textColor: "{colors.on-terracotta}"
    rounded: "{rounded.md}"
  card:
    backgroundColor: "{colors.cream-surface}"
    rounded: "{rounded.lg}"
  studio-panel:
    backgroundColor: "{colors.cream-surface}"
    rounded: "{rounded.panel}"
    padding: "1rem"
  input:
    backgroundColor: "{colors.cream-surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "2.5rem"
  segmented-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.cream-surface}"
  tab-active:
    textColor: "{colors.ink}"
  status-pill:
    rounded: "{rounded.pill}"
    padding: "0.15rem 0.6rem"
---

# Design System: Mokusocial

## Overview

**Creative North Star: "The Warm Workbench"**

Mokusocial is the place where Mokultur's editors turn a link, a clip or a note into a finished post. The interface behaves like a well-kept workbench: warm cream surfaces, ink text, quiet tools laid out in the same place every time, and a single terracotta element that always marks the next production step. The product content (the post previews) is the loudest thing on screen. The chrome around it stays calm.

The system is **Tabler UI 1.6.1** (Bootstrap 5 bundled, CSS only) with Mokultur's brand applied through `--tblr-*` tokens in `src/app.css`. Svelte owns all state and Tabler owns the paint: there is no Bootstrap JavaScript, and dropdowns, collapses, tabs and dialogs are driven by Svelte (`class:show`, `class:active`, native `<dialog>` with the `use:modal` action in `src/lib/modal.ts`). Icons come from `@tabler/icons-svelte` through `src/lib/components/Icon.svelte`. Tailwind is not used anywhere in the app UI.

The code's own label for this direction (Hallmark comment in `+layout.svelte` and `content/[id]`): *genre editorial · macrostructure workbench · tone warm operational · anchor hue terracotta.*

**Key Characteristics:**
- Warm cream in light mode, deep warm neutrals in dark mode, both from the same `light-dark()` tokens.
- One terracotta voice per screen: the primary action ("Buat konten", "Render video", "Render gambar").
- Selected states are ink (near-black on cream, near-white in dark mode), never terracotta.
- Production state uses Tabler's status colours: Draft grey, Generated blue, Rendered green.
- Phone-first workflow: every task in the content flow can be completed at 375px.

## Colors

A warm, low-chroma neutral world with one saturated brand accent and a small set of status colours.

### Primary
- **Mokultur Terracotta** (#B7442B): `--tblr-primary`. The single call to action on a screen, links, focus rings, the active sidebar mark. Tabler derives its tints (`--tblr-primary-lt`) from it; those tints mark a chosen template or asset choice.
- **Deep Terracotta** (#93361F): link hover.

### Neutral
- **Cream Page** (#F3F0E9 / night #11110F): `--tblr-body-bg`, the page behind cards.
- **Cream Surface** (#FFFCF7 / night #1A1916): `--tblr-bg-surface`, cards, panels, inputs.
- **Cream Surface Secondary** (#F8F5EF / night #211F1B): `--tblr-bg-surface-secondary`, hover rows, preview stage, nested groups.
- **Sand Border** (#D8D1C5 / night #37332E): `--tblr-border-color`, every divider and resting border.
- **Sand Border Active** (#B9AE9E / night #5A544B): `--tblr-border-color-active`, hover borders, dashed upload targets.
- **Ink** (Tabler body colour): text and every selected state. **Ink Muted** (`--tblr-secondary-color`): hints, meta lines, inactive tabs.

### Status
- **Generated Blue**, **Rendered Green**, **Stale Amber**, **Danger Red**: Tabler's `--tblr-blue`, `--tblr-green`, `--tblr-yellow`, `--tblr-danger`. Used only for state (status pills, render chip, alerts, destructive buttons), never for decoration.

### Brand content colours
- **Mokultur Neon** (#F1FF32) and the template palettes live inside post previews and renders only. They never style the app chrome.

### Named Rules
**The One Voice Rule.** Terracotta appears on one primary action per view, plus links and focus. Tabs, filters, segmented controls and toggles select in ink.

**The Quiet Destruction Rule.** Destructive actions in lists are secondary-colour icons that turn red on hover or focus. Red at rest is reserved for confirmed danger (Danger Zone card, delete dialogs).

## Typography

**Body Font:** Inter (system-ui fallback), self-hosted: `app.html` links `/fonts/google/app.css` (Google's files and rules, mirrored by `scripts/mirror-google-fonts.ts`). Nothing loads from Google at runtime.
**Mono Font:** JetBrains Mono, for IDs, URLs, hex codes and storage paths.

**Character:** One neutral grotesque throughout; hierarchy comes from weight and size, not from a second family. Post previews use their own template fonts and are not part of the app type scale.

### Hierarchy
- **Page title** (600, 1.25rem): `.page-title` in every `.page-header`; content titles in the editor are truncated to one line.
- **Title** (600, 1rem): `.card-title`, dialog `.modal-title`.
- **Section** (750, 0.8125rem, 0.01em tracking): inspector headings (`.ins-heading h3`, `.ins-title`).
- **Body** (400, 0.875rem, 1.43): Tabler base; list rows, form values.
- **Label** (600, 0.75–0.8125rem): form labels (`.ins-label`), meta lines, status pills, key hints.
- Numbers that change (counts, sizes, time codes) use `.tabular-nums`.

## Layout

- **Shell:** Tabler vertical sidebar (`aside.navbar.navbar-vertical.navbar-expand-lg`, 16rem) + `.page-wrapper` with `main.page-body > .container-xl`. Below 992px the sidebar becomes a sticky top bar with a collapsible menu, and phones get a fixed bottom nav (Dashboard, Content, Create, More).
- **Content workspace** (`/content/[id]`): the sidebar folds to icons (`html[data-bs-sidebar=folded]`, 4rem), the container is `.container-fluid`, and page padding drops to 0.75rem.
- **Studio** (`StudioShell.svelte`): at ≥1200px wide and ≥680px tall it is a one-screen grid (toolbar, notices, inspector on the left; preview column on the right, `--stage-width: clamp(21rem, 24vw, 28rem)`), sized by `use:workspaceHeight`. The inspector scrolls inside itself, and the split inspector shows Teks and Media & Gaya side by side. From 768px the preview sits beside the inspector; below 768px it is a sticky stage under the top bar with a mobile action dock.
- **Spacing:** Tabler spacers (0.25 / 0.5 / 1 / 1.5 / 2rem). Page padding is 1.5rem on desktop and 1rem on phones; inspector sections use 1.5rem between groups and 0.75rem inside.
- **Touch:** below 768px every `.btn`, `.form-control`, `.form-select`, `.nav-link`, `.dropdown-item` is at least 44px tall and inputs are 16px to prevent iOS zoom.

## Elevation & Depth

Mostly flat and tonal. Depth comes from surface steps (page → surface → surface-secondary) and sand borders, not shadows. Tabler's card shadow stays subtle, and the only lifted elements are dialogs (top layer with a 50% backdrop), the open dropdown menu and the primary render button (a soft terracotta glow). Post previews keep their own drop shadow (`.preview-host`) so they read as an object on the workbench.

## Shapes

- 6px for controls (buttons and inputs are 40px tall on desktop, 44px on phones), 8px for cards and choice rows, 1rem for studio panels (toolbar, inspector, preview stage), pill radius for status pills, badges and the render chip.
- Dashed sand borders mean "add or drop something here" (upload tiles, add-slide tile, AI suggestion buttons).

## Components

- **Buttons:** `.btn-primary` (terracotta) for the one next step. `.btn-outline-secondary` for ordinary actions. `.btn-ghost-secondary` for toolbar-level quiet actions ("Render ulang", shortcut strip). `.btn-success` only for a ready download. `.btn-outline-danger` / `.btn-danger` only in confirmed destructive contexts.
- **Tabs:** underline tabs with no boxes: inactive in muted ink, active in ink with a 2px ink underline. Used for page tabs (Desain · Caption · Sumber) and studio tabs (Edit · Template). Keep `role=tablist/tab`, `aria-selected` and roving tabindex.
- **Filters and segmented controls:** pills (`.nav-pills` stage filter) and `.seg` groups select in ink with surface-coloured text. State lives in `aria-pressed` / `aria-current`.
- **Status:** `.status.status-{secondary|blue|green|red}` for Draft / Generated / Rendered / Failed. `.render-chip[data-state]` in the studio preview header.
- **Cards and lists:** `.card` with `.card-header` + `.list-group-flush` rows. Rows show title, one muted context line and a meta line, with the status pill and a quiet icon action on the right.
- **Forms:** Tabler `.form-control`, `.form-select`, `.form-range` (terracotta thumb), `.form-check`. Studio labels use `.ins-label` (label text above the control), values use `.badge.bg-secondary-lt.tabular-nums`, hints use `.form-hint`. Colours use `HexColorControl` (fixed square swatch + mono hex input).
- **Overlays:** native `<dialog class="app-dialog">` + `.modal-content` (header, body, footer). Add `app-dialog--sheet` for a bottom sheet on phones and `app-dialog--lg` for wide pickers.
- **Menus:** `MoreMenu.svelte` renders a Tabler `.dropdown-menu.show` with `role=menu/menuitem` and arrow-key focus.
- **Empty states:** Tabler `.empty` with icon, title, one-sentence subtitle and a single action.
- **Post previews:** mock-ups inside `.canva-preview-canvas`, `.carousel-preview` and `.template-reference-art` keep Tailwind-equivalent rules from `src/preview-utilities.css` so they match the renderer pixel for pixel. Template previews render in a sandboxed iframe (`EditorialPreview`).

## Do's and Don'ts

- **Do** use `--tblr-*` tokens for every colour, border and surface. **Don't** hard-code hex values in app chrome (template/preview colours are the exception).
- **Do** keep one terracotta action per view. **Don't** use terracotta for selected tabs, filters or toggles.
- **Do** drive Tabler components with Svelte state. **Don't** import Bootstrap or Tabler JavaScript.
- **Do** keep studio mock-up classes inside the preview roots. **Don't** add Tailwind or Tailwind-style utility classes to app UI. Use Tabler/Bootstrap utilities or scoped CSS.
- **Do** check new screens at 1440 and 375, light and dark (`apps/web/scripts/ui-screenshots.ts` against `scripts/preview.sh`).
- **Don't** show social publishing controls in the content flow (see `PRODUCT.md`).
