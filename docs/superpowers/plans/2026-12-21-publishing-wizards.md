# Publishing wizards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A connect wizard (Siapkan publikasi), a six-step post wizard that replaces Buat post and the editor's composer, and an editable Story (in the wizard and while the post is scheduled).

**Architecture:** Story settings are one validated shape (`@ngomten/shared` story-settings) stored on the Instagram target's `options.story`; the template engine turns them into a look (background, contrast, logo) used by both the browser preview and the worker's renderer. The post wizard is today's `PostComposer` re-arranged into steps (same state, same request) plus the Story step; the connect wizard is a new page on the existing token and TikTok endpoints.

**Tech Stack:** SvelteKit 2 + Svelte 5 runes, shadcn-svelte, Bun 1.4 (`bun test`), drizzle + MariaDB, Playwright renderer, TypeScript worker.

**Spec:** `docs/superpowers/specs/2026-12-21-publishing-wizards-design.md`

## Global Constraints

- Web only; never touch `apps/android/**` or `docs/android-editor-native.md`.
- UI follows `apps/web/DESIGN.md`; each task that adds a pattern updates it and bumps `updated:`.
- New screens checked at 375 / 768 / 1440, light and dark; `cd apps/web && bunx svelte-kit sync && bun run check` → 0 errors, 0 warnings.
- Copy in Indonesian, plain, "Anda". Quoted strings in the spec are used verbatim.
- Tokens are never returned, logged or shown; answers of `/api/social/instagram/token` never contain one.
- Connecting accounts: workspace admins. Posting and Ubah Story: any workspace member who can post today. "Jadikan bawaan": admins.
- Never run `tests/worker.test.ts`, `canva_workflow.test.ts`, `render.test.ts` or `*_browser` tests.
- Label 1–24 characters (default "POST BARU"), hint up to 90 (null = automatic), colour `#RRGGBB`.
- Same video for Story only for Reels/video 3–60 s and at most 100 MB.

## Review Focus

1. A Story edit that races the worker (post due within a minute, or already processing) must answer 409 and change nothing — test in Task 4.
2. A brand whose colours are all light ("Malam": ink `#F8FAFC`) must still give readable text on "Warna brand" and on a light "Warna sendiri" — test in Task 2.
3. Targets queued before this deploy (no `options.story`) must post their Story exactly as today — test in Task 3.
4. A token account marked `storyUnsupported` must not get Story turned on, neither in createPost nor through Ubah Story — test in Task 4.
5. Hostile label/hint text (HTML, 500 characters, line breaks) and a bad colour must be clamped/escaped/refused, never break the card — tests in Tasks 1 and 2.

---

### Task 1: Story settings shape (shared)

**Files:**
- Create: `packages/shared/src/story-settings.ts`
- Modify: `apps/worker/src/social-meta.ts` (storyShareSource uses `storyVideoFits`; `STORY_VIDEO_MAX_BYTES` moves to shared and is re-exported)
- Test: `tests/story_settings.test.ts`

**Interfaces:**
- Produces:
  - `type StoryContent = "card" | "video" | "sticker"`
  - `type StoryBackground = { kind: "blur" } | { kind: "brand" } | { kind: "color"; color: string }`
  - `interface StorySettings { content: StoryContent; label: string; hint: string | null; background: StoryBackground; showLogo: boolean }`
  - `interface StoryDefaults { enabled: boolean; label: string; hint: string | null; background: StoryBackground; showLogo: boolean }`
  - `type StoryConnection = "meta_token" | "session"`
  - `const STORY_LABEL_MAX = 24`, `STORY_HINT_MAX = 90`, `STORY_VIDEO_MAX_BYTES = 100 * 1024 * 1024`
  - `const BUILTIN_STORY_DEFAULTS: StoryDefaults = { enabled: false, label: "POST BARU", hint: null, background: { kind: "blur" }, showLogo: true }`
  - `storyVideoFits(kind: string | undefined, file: { storageKey: string; mimeType?: string; duration?: number | null; bytes?: number | null } | undefined): boolean`
  - `defaultStoryContent(connection: StoryConnection, videoFits: boolean): StoryContent` — token: video when it fits else card; session: sticker
  - `readStorySettings(raw: unknown, ctx: { connection: StoryConnection; videoFits: boolean; defaults?: StoryDefaults }): StorySettings`
  - `readStoryDefaults(raw: unknown): StoryDefaults`
  - `storySummary(settings: StorySettings): string`

- [ ] **Step 1: Write the failing tests** (`tests/story_settings.test.ts`)
  - `storyVideoFits`: reels 30 s mp4 → true; 3 s and 60 s → true; 2.9 s and 61 s → false; photo kind → false; bytes 101 MB → false; bytes unknown → true; jpg file with reels kind → false.
  - `defaultStoryContent("meta_token", true) === "video"`, `("meta_token", false) === "card"`, `("session", true) === "sticker"`.
  - `readStorySettings({}, { connection: "meta_token", videoFits: false })` → `{ content: "card", label: "POST BARU", hint: null, background: { kind: "blur" }, showLogo: true }`.
  - content per connection: token + `"sticker"` → `"card"`; session + `"video"` → `"sticker"`; token + `"video"` with `videoFits:false` → `"card"`; session + `"card"` → `"card"`.
  - label: `"  <b>Baru</b>\n" ` → `"<b>Baru</b>"` trimmed, line breaks → spaces (escaping is the template's job); 30 characters → first 24; empty/whitespace → `"POST BARU"`.
  - hint: 200 characters → first 90; `""` and `"   "` → `null`; `"Lihat\nprofil"` → `"Lihat profil"`.
  - background: `{ kind: "color", color: "#ff00aa" }` → color `"#FF00AA"`; `{ kind: "color", color: "red" }` → `{ kind: "blur" }`; `{ kind: "brand" }` kept; unknown kind → blur.
  - `showLogo: "no"` → `true` (only a boolean false turns it off).
  - `defaults` given: missing fields come from them (label "SEGERA" when raw has no label).
  - `readStoryDefaults({ enabled: true, label: "X", background: { kind: "brand" }, showLogo: false })` → those values, hint null; `readStoryDefaults(null)` equals `BUILTIN_STORY_DEFAULTS`.
  - `storySummary`: card blur → `Kartu "POST BARU", latar buram`; card brand → `Kartu "POST BARU", warna brand`; card color → `Kartu "POST BARU", warna #FF00AA`; video → `Video yang sama`; sticker → `Post asli (bisa diketuk)`.

- [ ] **Step 2: Run** `bun test tests/story_settings.test.ts` — Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `packages/shared/src/story-settings.ts` (pure, no imports beyond TS). Then `apps/worker/src/social-meta.ts`: `storyShareSource` returns `"same-video"` iff `mode === "same" && storyVideoFits(kind, file)`; import `STORY_VIDEO_MAX_BYTES` from shared and keep exporting it from social-meta.
- [ ] **Step 4: Run** `bun test tests/story_settings.test.ts tests/social_publish.test.ts` — Expected: PASS (existing storyShareSource tests unchanged).
- [ ] **Step 5: Commit** `git commit -m "Story settings: one validated shape for Story options"`

### Task 2: Story look in the template (contrast, brand colour, logo)

**Files:**
- Modify: `packages/template-engine/src/share-story.ts`
- Test: `tests/share_story_card.test.ts`

**Interfaces:**
- Consumes: `StoryBackground` (Task 1, import from `@ngomten/shared/src/story-settings`).
- Produces:
  - `relativeLuminance(hex: string): number | null` (WCAG formula; null for non-hex)
  - `interface StoryLookBrand { ink?: string; accent?: string; highlight?: string; hasDarkLogo: boolean }`
  - `interface StoryLook { backgroundColor: string | null; textColor: string; logo: "normal" | "dark"; labelColor: string; labelTextColor: string }`
  - `resolveStoryLook(background: StoryBackground, brand: StoryLookBrand): StoryLook`
  - `ShareStoryInput` gains `backgroundColor?: string | null` and `textColor?: string`.

Rules (`resolveStoryLook`):
- `blur` → `backgroundColor: null`, `textColor: "#FFFFFF"`, `logo: "normal"` (today's look).
- `brand` → the lowest-luminance of ink/accent/highlight whose luminance ≤ 0.179; none → `"#0B0B0F"`.
- `color` → that colour.
- `textColor`: whichever of `#FFFFFF` / `#0B0B0F` has the higher contrast with the background (threshold 0.179).
- `logo`: `"dark"` when the background is dark and `hasDarkLogo`, else `"normal"`.
- `labelColor` = highlight || accent || `#F1FF32`, `labelTextColor` = ink || `#000000`; when `labelColor` equals the background (case-insensitive) the label swaps to `textColor` on the background colour.

- [ ] **Step 1: Write the failing tests** (append to `tests/share_story_card.test.ts`)
  - `relativeLuminance("#FFFFFF")` ≈ 1, `("#000000")` = 0, `("red")` null.
  - Malam brand `{ ink: "#F8FAFC", accent: "#38BDF8", highlight: "#FDE047", hasDarkLogo: true }` with `{ kind: "brand" }` → `backgroundColor "#0B0B0F"`, `textColor "#FFFFFF"`, `logo "dark"`.
  - Brand `{ ink: "#111827", highlight: "#F1FF32" }` → background `#111827`, text white.
  - `{ kind: "color", color: "#FDE047" }` → text `#0B0B0F`, `logo "normal"` even with `hasDarkLogo`.
  - Brand whose highlight is the darkest (`{ highlight: "#1E1B4B", ink: "#FFFFFF" }`) → background `#1E1B4B`, `labelColor "#FFFFFF"`, `labelTextColor "#1E1B4B"`.
  - `renderShareStoryHtml({ ..., backgroundColor: "#FDE047", textColor: "#0B0B0F" })`: contains `background:#FDE047`, no `class="bg"` blur layer, `.hint` colour `#0B0B0F`; without backgroundColor the blur layer is there (today's output).
  - Label `<script>alert(1)</script>` is escaped in the HTML.
- [ ] **Step 2: Run** `bun test tests/share_story_card.test.ts` — Expected: FAIL (functions missing).
- [ ] **Step 3: Implement** in `share-story.ts`: the three functions and the template branch (a flat `main` background and no `.bg`/`.shade` when `backgroundColor` is set; `.hint{color:${textColor||"#fff"}}`; the logo's drop shadow only on blur).
- [ ] **Step 4: Run** `bun test tests/share_story_card.test.ts` — Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Story card: brand/own colour backgrounds with contrast-chosen text and logo"`

### Task 3: Worker and renderer follow options.story

**Files:**
- Modify: `apps/worker/src/social-meta.ts` (add `storyPlan`), `apps/worker/src/social.ts` (`queueStoryShare`), `apps/image-renderer/src/share-story.ts` (`renderShareStory`)
- Test: `tests/social_publish.test.ts`

**Interfaces:**
- Consumes: Task 1 (`readStorySettings`, `storyVideoFits`, `StoryBackground`), Task 2 (`resolveStoryLook`).
- Produces:
  - `interface StoryPlan { source: "same-video" | "card"; sticker: boolean; label: string; hint: string; background: StoryBackground; showLogo: boolean }`
  - `storyPlan(options: Record<string, unknown> | null | undefined, file: {...same as storyVideoFits}, mode: "sticker" | "same", username: string | null): StoryPlan`
  - `renderShareStory(input: { workspaceId; imageKey; aspect; outKey; hint?: string; label?: string; background?: StoryBackground; showLogo?: boolean })`

Rules (`storyPlan`): connection = `mode === "same" ? "meta_token" : "session"`; without `options.story` → `source = storyShareSource(kind, file, mode)`, `sticker = mode === "sticker"`, label "POST BARU", blur, logo on (today). With it → `readStorySettings(options.story, { connection, videoFits })`; `video` → same-video if `storyVideoFits` (else card); `sticker` → card + sticker (session only); `card` → card without sticker. `hint` = settings.hint ?? `shareStoryHint({ tappable: sticker, username })`.

- [ ] **Step 1: Write the failing tests** (new `describe("storyPlan")` in `tests/social_publish.test.ts`)
  - no story, token, reels 30 s → `{ source: "same-video", sticker: false }`; no story, session photo → `{ source: "card", sticker: true, label: "POST BARU", hint: "Ketuk untuk lihat post", background: { kind: "blur" }, showLogo: true }`.
  - token + `{ content: "card", label: "Rilis", hint: null, background: { kind: "brand" }, showLogo: false }` on a 30 s reel → card, no sticker, hint `Lihat post lengkapnya di profil @mokultur`, brand background, logo off.
  - token + `{ content: "video" }` on a 108 s reel → card.
  - session + `{ content: "card" }` → no sticker, profile hint.
  - token + `{ content: "sticker" }` → card, no sticker.
- [ ] **Step 2: Run** `bun test tests/social_publish.test.ts` — Expected: FAIL (storyPlan missing).
- [ ] **Step 3: Implement** `storyPlan`; change `queueStoryShare` to build options from it (`sticker` decides `shareMediaPk`/`sticker` fields as today); `renderShareStory` loads the brand, calls `resolveStoryLook(background ?? { kind: "blur" }, { ink, accent, highlight, hasDarkLogo: Boolean(files.brand.primaryLogoDarkUrl) })`, passes `backgroundColor`, `textColor`, label colours, `label`, and the logo per `look.logo` (none when `showLogo === false`).
- [ ] **Step 4: Run** `bun test tests/social_publish.test.ts tests/share_story_card.test.ts` — Expected: PASS, including the existing "Story after the post uses same mode" test.
- [ ] **Step 5: Commit** `git commit -m "Worker: Story follows the post's Story settings; old posts unchanged"`

### Task 4: Server — Story on posts, Ubah Story, workspace defaults

**Files:**
- Modify: `apps/web/src/lib/server/social-posts.ts` (createPost reads `options.story`; `listPosts` files gain width/height/duration/bytes; `publishedOutputIds`)
- Create: `apps/web/src/lib/server/social-story.ts`, `apps/web/src/routes/api/social/posts/[id]/targets/[targetId]/story/+server.ts`
- Modify: `apps/web/src/lib/server/workspace-prefs.ts`, `apps/web/src/routes/api/workspace-prefs/+server.ts` (doc comment)
- Test: `tests/story_edit.test.ts` (fake DB, `tests/helpers/fake-db`)

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - createPost: Instagram input `options.story` → `igOptions.story = readStorySettings(raw, { connection, videoFits: storyVideoFits(kind, media.files[0]) })`, only when `shareToStory` ends up true.
  - `class StoryLockedError extends Error` and `updateTargetStory(input: { postId: string; targetId: string; workspaceId: string; shareToStory: boolean; story: unknown }, now?: Date): Promise<{ options: Record<string, unknown> }>` — throws `PostInputError` (400) or `StoryLockedError` (409).
  - `PATCH /api/social/posts/[id]/targets/[targetId]/story` `{ shareToStory: boolean, story?: object }` → `{ options }`; same-origin check; `requireWorkspace`.
  - `WorkspacePrefs.storyDefaults: StoryDefaults | null`; `PATCH /api/workspace-prefs { storyDefaults }` (admins, existing route).
  - `publishedOutputIds(workspaceId: string, outputIds: string[]): Promise<Set<string>>`.

Rules (`updateTargetStory`): target must be in the workspace and post, platform instagram, `options.kind !== "story"`, no `options.storyOf`, status `queued`, and the post's `scheduledAt` more than 60 s after `now` — else `StoryLockedError("Post ini sudah diproses; Story tidak bisa diubah lagi.")`. Turning on with a token account marked `storyUnsupported` → `PostInputError(META_COPY.storyBusiness)`. The update's WHERE repeats `status = 'queued'`. Off → `shareToStory` removed and `story` kept (so turning it back on restores the choices).

- [ ] **Step 1: Write the failing tests** (`tests/story_edit.test.ts`)
  - updates a queued target of a post scheduled in 2 h: options become `{ kind: "photo", shareToStory: true, story: { content: "card", ... } }`.
  - post due in 30 s → StoryLockedError; target `processing` → StoryLockedError; a Story target (`options.storyOf`) → StoryLockedError; another workspace → StoryLockedError, no update written.
  - token account with `storyUnsupported` + `shareToStory: true` → PostInputError with `META_COPY.storyBusiness`; `shareToStory: false` on it → allowed.
  - session account with `story.content: "video"` → stored `"sticker"`.
  - turning off keeps `story` and drops `shareToStory`.
  - `normalizeWorkspacePrefs({ storyDefaults: { enabled: true, label: "Baru" } })` → `storyDefaults.enabled === true`, label "Baru"; `normalizeWorkspacePrefs({})` → `storyDefaults: null`; `saveWorkspacePrefs(id, { storyDefaults: "x" })` → `{ error: "storyDefaults harus berupa objek." }`.
  - route: wrong origin → 403; StoryLockedError → 409 `{ error }`; PostInputError → 400.
- [ ] **Step 2: Run** `bun test tests/story_edit.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** the functions and the route; createPost change.
- [ ] **Step 4: Run** `bun test tests/story_edit.test.ts tests/manual_posts.test.ts tests/social_publish.test.ts` — Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Ubah Story while a post is scheduled; Story defaults in workspace preferences"`

### Task 5: Token check details for the wizard

**Files:**
- Modify: `packages/publishing/src/meta.ts` (`MetaTokenReport` gains `pagesWithoutInstagram: string[]`, `scopesKnown: boolean`), `apps/web/src/lib/server/meta-connect.ts` (lookup returns both), `apps/web/src/lib/server/rate-limit.ts` (`metaToken.max` 20)
- Create: `apps/web/src/lib/meta-checklist.ts`
- Test: `tests/meta_connect.test.ts`, `tests/meta_checklist.test.ts`

**Interfaces:**
- Produces:
  - `type TokenLookup = { accounts: Array<{ igUserId: string; username: string; pageName: string }>; missingScopes: string[]; expiresAt: string | null; shortLived: boolean; problem: string | null; pagesWithoutInstagram: string[]; scopesKnown: boolean }`
  - `interface TokenCheck { id: "read" | "pages" | "instagram" | "scopes" | "expiry"; state: "ok" | "fail" | "warn" | "waiting"; text: string; fix?: "token" | "persiapan" }`
  - `tokenChecklist(answer: { lookup: TokenLookup } | { error: string }, now?: Date): TokenCheck[]`
  - `tokenNext(checks: TokenCheck[]): "connect" | "extend" | "fix"`

Copy (verbatim from spec where quoted): read fail "Token ini tidak bisa dibaca. Salin ulang dari Graph API Explorer."; pages ok "Halaman Facebook ditemukan: <names>"; pages fail "Token ini tidak membuka Halaman mana pun. Ulangi langkah Token dan pilih Halaman Anda."; instagram ok "Akun Instagram: @<username>" (several → "<n> akun Instagram, pilih satu"); instagram fail "Halaman <name> belum terhubung ke akun Instagram." (fix persiapan); scopes ok "Izin publikasi lengkap"; fail "Izin yang belum dicentang: <list>" (fix token); unknown "Izin belum bisa dibaca; dicek lagi saat menghubungkan." (warn); expiry long "Token Halaman tidak kedaluwarsa"; short "Token ini berakhir dalam <N jam|N menit>. Di langkah berikutnya kita buat jadi jangka panjang." (warn). A check after a failed one is `waiting` with "Diperiksa setelah langkah di atas beres." `tokenNext`: any fail → fix; else expiry warn from shortLived → extend; else connect.

- [ ] **Step 1: Write the failing tests**: lookup with P2 (no IG) returns `pagesWithoutInstagram: ["Halaman Lain"]`, `scopesKnown: true`; debug failing → `scopesKnown: false`; and checklist cases: error answer, no pages, pages without IG, missing scopes, unknown scopes, short-lived 1 h, long-lived complete → `tokenNext` connect / extend / fix.
- [ ] **Step 2: Run** `bun test tests/meta_connect.test.ts tests/meta_checklist.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** Update the existing lookup test's expected object with the two new fields.
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Token check: pages without Instagram, unknown scopes, checklist copy"`

### Task 6: Connect wizard page (Part 1)

**Files:**
- Create: `apps/web/src/lib/components/StepBar.svelte`, `apps/web/src/lib/components/publish/TiktokConnect.svelte`, `apps/web/src/lib/components/publish/MetaGuideArt.svelte`, `apps/web/src/routes/publishing/mulai/+page.server.ts`, `apps/web/src/routes/publishing/mulai/+page.svelte`
- Modify: `apps/web/src/routes/publishing/+page.svelte` (TikTok dialog body → `TiktokConnect`; "Panduan" header button; `?connect=instagram` opens the Instagram dialog; empty state card → wizard), `apps/web/src/routes/dashboard/+page.svelte` (href `/publishing/mulai`), `apps/web/DESIGN.md` ("Siapkan publikasi")

**Interfaces:**
- Consumes: Task 5 (`tokenChecklist`, `tokenNext`, `TokenLookup`); `POST /api/social/instagram/token` (`{ token }` lookup, `{ token, igUserId }` connect).
- Produces:
  - `StepBar` props `{ steps: Array<{ id: string; label: string }>; current: number; onselect: (index: number) => void; label?: string }` — the markup of `/brand/mulai`'s bar (grid of thin bars, label under, phones name only the current step as "<label> · langkah N dari M").
  - `TiktokConnect` props `{ current: { username: string | null; proxyHint?: string | null } | null; tiktokWindow: boolean; active: boolean; onconnected: (account) => void }` — the dialog's state, login loop (`active` replaces `ttOpen`), import form and `LoginWindow`.
  - `MetaGuideArt` props `{ step: "explorer" | "app" | "permissions" | "generate" | "copy" | "debugger" }` — inline SVG in theme colours, highlighted control.
  - page load `{ isAdmin, metaToken, tiktokEnabled, tiktokWindow, instagramWindow, accounts }`.

Behaviour: steps Akun · Persiapan · Token · Cek · Perpanjang · TikTok · Selesai, as spec §5; unticked platform steps and Perpanjang (unless the token is short-lived) are skipped by Lanjut; non-admins see "Minta admin workspace menghubungkan akun."; without `metaToken` the Instagram steps show one line and a button to `/publishing?connect=instagram`. Paste triggers a check (debounced 400 ms after a paste of ≥ 40 characters) and **Periksa** re-checks. Leaving clears the token (`beforeNavigate` + `onpagehide`).

- [ ] **Step 1:** Build `StepBar`, `TiktokConnect` (move code, no behaviour change), `MetaGuideArt`.
- [ ] **Step 2:** Build the page and server load; dashboard href; Akun publikasi changes.
- [ ] **Step 3: Run** `cd apps/web && bunx svelte-kit sync && bun run check` — Expected: 0 errors, 0 warnings. Run `bun test tests/meta_checklist.test.ts tests/meta_connect.test.ts` — PASS.
- [ ] **Step 4:** DESIGN.md "### Siapkan publikasi" (step list, checklist pattern, StepBar reuse), bump `updated:`.
- [ ] **Step 5: Commit** `git commit -m "Siapkan publikasi: guided Instagram token and TikTok connect"`

### Task 7: Story editor and live preview

**Files:**
- Create: `apps/web/src/lib/components/publish/StoryEditor.svelte`, `apps/web/src/lib/components/publish/StoryPreview.svelte`, `apps/web/src/lib/story-frame.ts`
- Modify: `apps/web/DESIGN.md` ("Story setelah tayang")

**Interfaces:**
- Consumes: Tasks 1–2.
- Produces:
  - `StoryEditor` props `{ enabled: boolean (bindable); settings: StorySettings (bindable); connection: StoryConnection; videoFits: boolean; videoReason: string; refused: boolean; makeDefault?: boolean (bindable, shown only when defined) }`
  - `StoryPreview` props `{ settings: StorySettings; file: { storageKey: string; mimeType: string; width?: number; height?: number } | null; thumbUrl?: string | null; username: string | null; tappable: boolean }`
  - `story-frame.ts`: `postPictureDataUrl(file, thumbUrl?): Promise<string | null>` (image → fetch → data URL; video → `<video>` at 1 s → canvas JPEG; failure → thumbnail or null) and `storyVideoReason(kind, file): string` ("Video ini 108 detik; Story maksimal 60 detik, jadi pakai kartu." / not a video / over 100 MB).

Preview: `renderShareStoryHtml` with the resolved look (brand from `useWorkspaceBrand()`, logos as plain URLs, dark logo per look), `fontOrigin: location.origin`, in `<iframe sandbox srcdoc>` at 300 px wide (100 % on phones, above the fields). `video` content shows the frame with the line "Video ini tayang di Story apa adanya."

- [ ] **Step 1:** Write `tests/story_frame.test.ts` for `storyVideoReason` (108 s reel, photo, 120 MB video, fitting reel → "") — run, FAIL; implement; PASS.
- [ ] **Step 2:** Build both components.
- [ ] **Step 3: Run** `bun run check` (apps/web) — Expected: 0/0.
- [ ] **Step 4:** DESIGN.md pattern, bump `updated:`.
- [ ] **Step 5: Commit** `git commit -m "Story editor with a live preview from the server's template"`

### Task 8: Post wizard (Part 2)

**Files:**
- Create: `apps/web/src/lib/components/publish/PostWizard.svelte` (from `PostComposer.svelte`, which is deleted), `apps/web/src/lib/publish-outputs.ts`
- Modify: `apps/web/src/routes/posts/new/+page.svelte`, `apps/web/src/routes/posts/new/+page.server.ts`, `apps/web/src/lib/components/publish/PublishDialog.svelte`, `apps/web/src/routes/api/outputs/[id]/publish/+server.ts`, `apps/web/DESIGN.md`
- Test: `tests/publish_outputs.test.ts`

**Interfaces:**
- Consumes: Task 4 (`storyDefaults` in prefs, `publishedOutputIds`, createPost `options.story`), Task 7 components.
- Produces:
  - `orderForPosting<T extends { title: string; name?: string; posted: boolean }>(outputs: T[], query: string): T[]` — unposted first (stable), case-insensitive filter on title and name.
  - `PostWizard` props = PostComposer's (`accounts, files, media, payload, caption, captionKey, busy, notify, onCreated, onShare`) plus `{ start?: number; contentLocked?: boolean; storyDefaults: StoryDefaults | null; contentReady: boolean; contentThumb?: string | null; dirty?: boolean (bindable) }`.
  - Load data (both `/posts/new` and `GET /api/outputs/[id]/publish`): `storyDefaults`; `/posts/new` outputs gain `posted: boolean`.

Behaviour (spec §6–7): steps Konten · Tujuan · Caption · Story · Waktu · Cek & kirim with `StepBar`; Story step skipped (one line why) when Instagram is off or the kind is Story; the Story switch starts from `storyDefaults.enabled` (off without), never on when `storyRefused`; "Jadikan bawaan untuk post berikutnya" only for admins, saved with `PATCH /api/workspace-prefs { storyDefaults }` after the post is created; Cek & kirim lists open problems with links to their steps and disables the button until none; the request body adds `targets[instagram].options.story`. `/posts/new` Konten: cards with thumbnail, title, kind, "siap"/"render lama", "Sudah diposting" badge, search box, Unggah file. In the dialog the wizard opens at Tujuan and Konten shows the output without "Ganti". Leaving `/posts/new` with choices warns (`beforeNavigate`, `onbeforeunload`).

- [ ] **Step 1:** Write `tests/publish_outputs.test.ts` (order, stable ties, filter by name, empty query) — run, FAIL; implement; PASS.
- [ ] **Step 2:** Build `PostWizard` from `PostComposer` (state kept, markup into steps), add the Story step; delete `PostComposer.svelte`.
- [ ] **Step 3:** Wire `/posts/new` (cards, search, posted badge, load) and `PublishDialog`.
- [ ] **Step 4: Run** `bun run check` — 0/0; `bun test tests/publish_outputs.test.ts tests/story_edit.test.ts` — PASS.
- [ ] **Step 5:** DESIGN.md "Buat post" pattern (wizard replaces composer), bump `updated:`; **Commit** `git commit -m "Buat post as a six-step wizard with the Story step"`

### Task 9: Ubah Story in Publikasi (Part 3)

**Files:**
- Create: `apps/web/src/lib/components/publish/StoryEditDialog.svelte`
- Modify: `apps/web/src/routes/posts/+page.svelte`, `apps/web/src/routes/posts/+page.server.ts`, `apps/web/DESIGN.md`

**Interfaces:**
- Consumes: Task 4 route, Task 7 components, `storySummary`.
- Produces: posts load adds `instagram: { connection: StoryConnection; username: string | null; storyUnsupported: boolean } | null`.

Behaviour: under each queued Instagram feed target (not `kind: "story"`, not `storyOf`) of a post scheduled more than a minute ahead: "Story setelah tayang · <storySummary>" + **Ubah Story**, or "Tanpa Story" + **Atur Story**; the dialog saves through the PATCH route, shows 409/400 messages as toasts and refreshes; posts sent now keep today's line without a button.

- [ ] **Step 1:** Build the dialog and the list line; extend the load.
- [ ] **Step 2: Run** `bun run check` — 0/0.
- [ ] **Step 3:** DESIGN.md, bump `updated:`; **Commit** `git commit -m "Publikasi: Ubah Story while the post is scheduled"`

### Task 10: Verify, review, deploy

- [ ] **Step 1:** `bun test` (whole suite, niced, output to the plan workspace). Expected: only the 99 known pre-existing failures (image_slots_designs 76, resource_content_list 6, content_pipeline 4, self_update 3, share_target 2, render-parity 9 set).
- [ ] **Step 2:** Build the branch (`NODE_OPTIONS=--max-old-space-size=2560 NGOMTEN_BUILD_DIR=build-preview nice -n 10 bun run build`), run it on port 3097 with the production `.env`, and screenshot `/publishing/mulai` (each step), `/posts/new` (each step) and `/posts` at 375/768/1440, light and dark, with a session made like `scripts/smoke.ts`; GET pages only, nothing submitted. Expected: no horizontal overflow, no console errors, preview card matches a worker render for the same settings.
- [ ] **Step 3:** Final whole-branch review (fresh reviewer), one fix pass.
- [ ] **Step 4:** Fast-forward `~/ngomten` main, deploy routine (build, swap, restart web + worker + social, smoke 3005, journal), public checks. No migration.
