# Instagram and Facebook from one post: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** one post publishes to Instagram and the linked Facebook Page, each with its own status.

**Architecture:** `facebook` joins `instagram` and `tiktok` as a platform. `packages/publishing/src/facebook.ts`
talks to the Page endpoints; the worker's `publishViaMeta` picks it for Facebook targets; the web app adds
the account, the target in Buat post and "Kirim ke Facebook" on Publikasi.

**Tech Stack:** Bun, TypeScript, SvelteKit (Svelte 5), Drizzle/MariaDB, Meta Graph API.

**Spec:** docs/superpowers/specs/2026-12-22-facebook-page-publishing-design.md

## Global Constraints

- No migration; behind `SOCIAL_META_TOKEN=1`. Copy in Indonesian. No token in logs, answers or metadata.
- No real post to Facebook during the work.
- Tests per file: `bun test tests/<file>`; types: `bun run check` in apps/web.

## Review Focus

- Meta answers nothing after the publish call → "Perlu dicek", never retried by itself (Task 1).
- Token without `pages_manage_posts` → Instagram still connects, Facebook says what is missing (Task 3).
- "Kirim ke Facebook" clicked twice → one target (Task 5).
- The render changed since the post went out → refused, not sent silently (Task 5).
- Session Instagram with "Bagikan juga ke Facebook" and the Facebook target → refused, no double post (Task 4).

### Task 1: Page publisher
**Files:** create `packages/publishing/src/facebook.ts`, `tests/facebook_publish.test.ts`; modify `meta.ts`, `index.ts`.
**Produces:** `publishToFacebook(secret: MetaSecret, input: FacebookPublishInput, deps): Promise<MetaPublishResult>`,
`facebookReelFits(media)`, `FACEBOOK_COPY`, `FACEBOOK_SCOPE`.
- [ ] Tests: reel flow (start, upload with `file_url` header, finish, permalink), 108 s video → `/videos`, photo,
  carousel (`attached_media[0]`), photo and video Story, errors (190, 200, 368, 613, code 1 before/after, no answer
  before/after, processing error), token never in the result. Fail → implement → pass → commit.

### Task 2: Worker
**Files:** `packages/publishing/src/rules.ts`, `packages/shared/src/social-limits.ts`, `apps/worker/src/{social,social-meta,meta-media,lanes,index,push-events}.ts`,
`packages/template-engine/src/share-story.ts`, `packages/content-engine/src/push/notify.ts`; tests in `tests/social_publish.test.ts`.
**Produces:** `SocialPlatform` includes `"facebook"`; `deps.meta.publishPage`; `shareStoryHint({ page })`; `validateSocialMedia("facebook", …)`.
- [ ] Tests: a Facebook target uses `publishPage` (never the service or Instagram's quota), pictures unpadded, its Story queued as Facebook,
  a Facebook account without a readable token is held, limits. Fail → implement → pass → commit.

### Task 3: Connecting the Page
**Files:** `apps/web/src/lib/server/meta-connect.ts`, `routes/api/social/instagram/token`, new `routes/api/social/facebook/connect`,
`lib/meta-checklist.ts`, `/publishing`, `/publishing/mulai`; tests `meta_connect`, `meta_checklist`.
**Produces:** `connectMetaAccount(...)` → `{ id, username, expiresAt, facebook: "connected" | "missing" | "off" }`; `activateFacebookPage(workspaceId, deps)`.
- [ ] Tests → implement → pass → commit.

### Task 4: Buat post
**Files:** `lib/server/social-posts.ts`, `lib/server/social-story.ts`, `PostWizard.svelte`, Story components, retry route; tests `facebook_target`, `story_edit`.
- [ ] Tests: `createPost` makes one target per platform with its own Story options; both Facebook ways together refused → implement → commit.

### Task 5: Kirim ke Facebook
**Files:** new `lib/server/facebook-target.ts`, `routes/api/social/posts/[id]/facebook`, `/posts`, `link-bio.ts`; tests `facebook_target`.
**Produces:** `addFacebookTarget(workspaceId, postId): Promise<{ id: string }>`.
- [ ] Tests: added once, refused when already there / files gone / files changed / Story / manual → implement → commit.

### Task 6: Docs, review, deploy
- [ ] docs/social-publishing.md; per-file tests; `bun run check`; whole-branch review; merge, build, restart, smoke; activate the Mokultur Page.
