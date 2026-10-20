# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Product Purpose

Mokusocial's requested experience supports creating, editing, generating, rendering, and downloading content from a phone. The user confirmed the full mobile workflow on 2026-09-20.

## Capabilities and Constraints

- The requested public-facing workflow has three statuses: Draft, Generated, Rendered. Rendered needs a green flag.
- Social publishing (2026-10-20, Bagas): each workspace connects one Instagram and one TikTok account (workspace admins, page Akun publikasi); members publish renders or uploads now or on a schedule from Publikasi → Buat post, and from the editor's Konten menu ("Publikasikan"). The content creation flow itself stays free of publishing controls.
- This request is for a design revamp plan. It does not authorize deployment or deletion of existing content or publication records.
- Existing implementation evidence: SvelteKit web application; source import, image uploads, generated captions, template-based image/carousel/video outputs, background processing, and downloadable render assets.

## Operating Context

The full workflow must be accessible on mobile. Desktop remains an existing supported context. No native mobile application or offline generation requirement has been specified.

## Evidence on Hand

- `src/routes/content/`: content list, creation, and editing.
- `src/lib/components/CanvaEditor.svelte`: existing output editor.
- `src/lib/components/EditorialStyleControls.svelte`: existing style controls.
- `src/app.css`: existing typography, themes, and tokens.
- `static/logos/`: existing brand assets.

## Product Principles

- Make the next content action easy to find on a phone.
- Express production progress through the three requested stages.
- Treat successful rendering as an export milestone.

## Open Decisions

Specific audience roles and usage frequency have not been confirmed. Navigation, visual treatment, multi-output completion rules, autosave, and publishing-service behavior are recommendations in the revamp plan, not independently approved product constraints.
