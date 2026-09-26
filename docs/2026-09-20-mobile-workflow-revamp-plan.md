# Mokusocial mobile workflow revamp plan

Date: 2026-09-20
Status: Planning deliverable; implementation has not started.
Design method: Impeccable, Operate mode.

## Confirmed scope

Support the full workflow on mobile: create, edit, generate, render, and download. Hide social publishing. Present only Draft, Generated, and Rendered as the main content stages, with a green flag for Rendered.

The recommendations below make that scope implementable. They are proposed behavior and layout, not claims about functionality already shipped. Preserve the existing web stack, user data, templates, output formats, and desktop editing capabilities.

## Outcome and design approach

A user should be able to start with a source and download a finished output entirely on a phone. Each screen makes its next action visible. Advanced controls remain available without dominating the first view.

Recommend retaining the existing monochrome foundation, brand assets, and Plus Jakarta Sans while restructuring the interface for touch. This keeps recognition across the existing app; a replacement brand identity is not necessary to meet the workflow goal. Use content thumbnails and previews to give each screen its visual character.

- Use one readable sans family for headings, labels, and input to reduce visual switching.
- Use neutral surfaces and strong text contrast; green flags identify current completed renders. Errors and warnings also carry text and icons.
- Use approximately 16px form text, 44–48px touch targets, and consistent spacing. Status labels must remain readable without uppercase microtype.
- Use subtle, short transitions to explain panel and state changes. Respect reduced motion.
- Preserve light/dark theme choice and visible keyboard focus.

## App structure

| Surface | Mobile arrangement | Purpose |
| --- | --- | --- |
| Content | Default landing page with search, stage filters, and thumbnail rows | Find work and resume it |
| Create | Dedicated source-to-generation flow | Start work without finding a hidden menu |
| Assets | Thumbnail library, upload, search, and selection | Reuse and add media |
| More | Templates, Caption Profiles, Dashboard, Jobs, Settings; Users for admins | Keep secondary tools accessible |

Use Content, Create, Assets, and More as the bottom navigation. On editor screens, replace the global bottom bar with the contextual action bar and provide a visible Back to Content link. This avoids stacking two fixed bars over the preview and keyboard.

Desktop uses the same labels and stages with persistent navigation and a wider editor. Dashboard becomes optional and focuses on unfinished work, render progress, and recent exports.

## Content list: `/content`

First viewport: Content title, search, All / Draft / Generated / Rendered filters, and the first content rows. Create remains accessible from the bottom navigation.

Each row shows a real thumbnail or meaningful media placeholder, title, stage, output readiness count, and last update. The title opens the editor. Keep row navigation and its overflow menu as separate interactive elements; the current implementation nests a delete button inside a link.

Use a single-column list on phones; permit greater density on desktop. Put delete inside the row menu. Remove bulk deletion from the main header. Preserve search/filter/scroll position when returning from the editor.

Distinguish an empty library, no search results, loading, and an unavailable list. Each gets an appropriate action: Create Content, Clear Search, or Retry.

## Creation: `/content/new`

1. Source: choose an existing supported source type, paste a link, or upload media. Show validation next to the relevant field and actual upload progress where available.
2. Format: choose from supported outputs, see template thumbnails, and set the editorial context/caption profile. Remember compatible previous choices while allowing changes.
3. Generate: save the source and begin processing. Move into the content workspace with a clear progress message and a route back to Content.

Allow users to move backward without losing inputs. Match available format choices to the source; explain unavailable choices. Maintain existing caption-only paths. Once a draft is saved, reopening it resumes work. Device-local form recovery is a separate implementation choice and must not imply that an unsaved file upload is already stored.

## Content workspace: `/content/[id]`

At the top show Back, the content title, stage, and save feedback. Follow with a compact output selector and three sections: Design, Caption, Details.

### Design

The selected output preview leads. Provide a full-screen preview and slide navigation where applicable. The active slide is clearly marked.

Group controls into Text, Media, Layout, and Advanced panels. Prefer inline expansion for short controls and full-height sheets for complex editing. All existing relevant controls remain reachable, including template selection, media replacement, crop/fit, typography, colors, and slide management. Sheet focus, dismissal, and unsaved edits must be explicit.

Support slide add, duplicate, reorder, and delete within existing minimum-slide rules. Provide move-left/move-right controls alongside drag reordering so precision dragging is never required. Long titles and captions must wrap without widening the page.

The contextual bottom action is Generate, Render, or Download. When the keyboard opens, place save feedback and relevant controls above it without obscuring the active field. Account for the device safe area.

Desktop presents preview and editing controls side by side. Mobile uses the same data and capabilities with sequential presentation.

### Caption

Show the editable caption, Copy Caption, generation controls, and accessible prior versions. Keep the user's text during failures. Regeneration must clearly indicate what will be replaced and preserve a recoverable previous version.

### Details

Group source metadata, source assets, context, and activity here. Keep operational jargon and raw job details outside the main editing flow. Useful errors appear near the action that failed, with deeper details available when needed.

## Stage and progress contract

Derive the visible stage from persisted preparation and artifact state. Do not implement this as a cosmetic rename of `contentStatus`: the current code stores content stages, output states, render records, and job states separately.

| Stage | Proposed condition | Primary action |
| --- | --- | --- |
| Draft | Source exists, but the requested generation has not produced usable content | Generate or Continue |
| Generated | Usable generated content exists; one or more intended media outputs still need a current render | Review and Render |
| Rendered | At least one intended media output exists and all intended outputs have successful, available artifacts matching their saved revisions | Download |

Caption-only content ends at Generated with Copy Caption. Do not require a meaningless render or mark an empty output collection Rendered.

At output level, each file has its own readiness. At content level, show counts such as “1 of 3 rendered.” Treat existing non-deleted outputs as intended outputs unless an explicit export-selection feature is added. Adding an output makes the aggregate incomplete.

Generation/render activity is a secondary message such as Queued, Generating, or Rendering. Failures preserve the last usable stage and provide a targeted retry. Do not invent completion percentages when the worker cannot report progress.

Track changes affecting rendered pixels or audio through a saved revision or equivalent fingerprint. A render records the revision used. Editing those inputs makes that output need rendering again. Caption-only changes need not invalidate video/image files unless that caption feeds rendered text.

If a render finishes after a newer edit, keep its file as a previous export and do not apply the green current-render flag. Previous files remain explicitly identified and downloadable. Missing files must not appear as ready.

Legacy approved/published records derive their new display stage from actual preparation and artifacts, not from publication success. Keep existing storage values initially, using one shared mapping for list, detail, dashboard, and filters. Audit ambiguous legacy records before any migration.

## Publishing removal

Hide header quick-publish actions, buttons beneath captions, the Publishing detail tab, destination/account controls, approval actions, publication status panels, and publish-success copy. Remove Publishing from navigation and publishing-focused dashboard content. Hide social connection settings in the simplified experience.

Keep source import from supported social URLs: importing source material is distinct from publishing to a destination. Keep useful format/aspect-ratio presets.

The implementation must also inspect direct `/publishing` access and existing queued publishing jobs. UI hiding alone does not prevent external posting. Recommended product behavior is to make publishing unavailable, reject new publish requests server-side, and prevent pending publication jobs from dispatching while retaining history. Exact handling of any already-running external request must be assessed before rollout; do not assume hiding the UI cancels it.

## Saving, progress, and export

- Autosave text and settings with Saving / Saved / Couldn't save feedback. Flush pending saves before generation or rendering; do not render an older revision when saving fails.
- Preserve unsaved input through recoverable network failures and guard navigation while saves are pending. Detect stale concurrent edits rather than silently overwriting them.
- Persist job identity server-side. Returning to the page or resuming a phone tab restores progress. Prevent duplicate submissions; re-enable retry only when appropriate.
- Show each completed output with Preview, Download, and Copy Caption. Provide supported single-file downloads first; a carousel bundle can be added where packaging is implemented.
- Use file names based on content/output names. Verify download behavior in mobile browsers; don't promise direct camera-roll saving.
- Keep an active render banner visible within the content workspace without requiring the Jobs page. Avoid a screen-blocking spinner for background work.

## Remaining app surfaces

- Templates: preview-led selection, compatible-format filtering, and focused mobile editing of defaults.
- Caption Profiles: readable form groups with primary options first and advanced instructions collapsed.
- Assets: touch-friendly selection and upload feedback; preserve original media references.
- Settings: grouped sections, clear save feedback, account/theme access, and no visible social publishing setup.
- Jobs and Users: mobile rows with expandable details; preserve role restrictions. Normal users should not need job internals to understand render progress.
- Dashboard: unfinished content, recent renders, and clear routes back to work; remove publishing counts and pipeline copy.

## Delivery sequence

1. Shared workflow model: specify and test derived stages, current artifact checks, multi-output rules, and edit invalidation. Inventory publication entry points and queued behavior.
2. App shell and Content: mobile navigation, list hierarchy, consistent statuses, hidden publishing entry points, and simplified dashboard.
3. Full mobile creation/editor: source flow, output switching, preview, all editing panels, caption actions, autosave, and keyboard-safe action bar.
4. Reliable export: durable progress, deduplication, targeted retry, revision-aware render completion, and mobile downloads.
5. Remaining routes and acceptance: apply the same component vocabulary to templates, assets, profiles, settings, jobs, and users; verify mobile and desktop workflows.

Primary implementation areas: `apps/web/src/routes/+layout.svelte`, `apps/web/src/app.css`, content routes/loaders/APIs, `CanvaEditor.svelte`, `EditorialStyleControls.svelte`, dashboard/settings/publishing routes, shared status helpers, content engine, worker, and both renderers. Existing unrelated worktree changes must be preserved.

## Acceptance checks

- Complete source entry, generation, edits, render, download, and caption copy at 360px and 390px phone widths without a desktop-only step.
- Inspect 320px overflow, phone landscape, tablet, and desktop layouts, including the soft keyboard, safe areas, long text, and multiple outputs.
- Verify image, carousel, video, and caption-only paths using existing supported templates and validation rules.
- Verify generation failure, partial preparation, render failure, duplicate taps, refresh during a job, and return after a suspended tab.
- Verify edit-after-render, edit-during-render, partial completion, missing artifact, and legacy approved/published mappings.
- Verify all publishing controls are absent from the agreed experience. If publishing is disabled, verify direct routes, APIs, and worker dispatch too.
- Verify keyboard focus, sheet dismissal, screen-reader labels, color-independent status feedback, both themes, and reduced motion.
- Validate actual download behavior on available iOS Safari and Android Chrome devices; report device checks that could not be performed rather than treating emulation as equivalent.
- Run project type checks/build and focused state/save/render tests when implemented. Planning-only changes require no runtime test run.

## Priorities beyond the requested simplification

Include autosave, render persistence, caption copy beside downloads, and remembered format choices in the core revamp because they directly support completing work on mobile.

Consider install-to-home-screen support, export bundles, completion notifications, and bulk actions later. Each adds implementation or interaction cost; offline generation/rendering is not part of this plan.
