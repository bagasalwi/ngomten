# Meta Token Publishing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Instagram account can be connected with a Meta (Facebook Login) token. Its posts
then go out through Meta's official API:
- collaborators on photo, carousel and Reels;
- the same media posted to Story after the post is live;
- carousels working again;
- 3:4 photos padded to 4:5.

**Architecture:** The token is a 4th way to connect the existing `platform = "instagram"` account
row. Its encrypted secret carries `method: "meta_token"` and its metadata carries
`connection: "meta_token"`.
- The worker branches on that before calling the Python social service.
- The new path talks to `graph.facebook.com` from TypeScript (`packages/publishing/src/meta.ts`).
- It hands Meta 2-hour HMAC-signed links served by a new public route.
- Images are made into JPEGs with ffmpeg, padded to 4:5 when taller.

**Tech Stack:** Bun 1.x tests (`bun test`), SvelteKit 2 + Svelte 5 runes, drizzle on MariaDB,
ffmpeg/ffprobe, Meta Graph API.

**Spec:** `docs/superpowers/specs/2026-12-21-meta-token-publishing-design.md`. Read it first;
this plan argues from it.

**Setup (once, in the worktree):** `cd ~/ngomten-meta && bun install --frozen-lockfile`.
Every command below runs from `~/ngomten-meta`. Run heavy work niced:
`nice -n 10 bun test …`, because the production server shares this machine.

## Global Constraints

- Graph base URL is `https://graph.facebook.com/${version}`, where version is
  `env.META_GRAPH_API_VERSION || "v25.0"` (`META_GRAPH_DEFAULT_VERSION`).
- Feature switch: `SOCIAL_META_TOKEN=1` enables the "Token Meta" tab and the connect API. With
  it off, the connect API answers 404 and the UI is unchanged. Publishing for already-connected
  token accounts does not depend on the switch.
- Secret shape:
  `{ method: "meta_token", pageAccessToken, pageId, igUserId, graphVersion }`, AES-GCM via the
  existing `encryptSecret`.
- The token (user or Page) never appears in:
  - any API response;
  - `response_metadata`;
  - `status_message`;
  - logs;
  - thrown error messages.
  Graph error bodies are stored with every `access_token` value replaced by `"***"`.
- Collaborators: at most `SOCIAL_LIMITS.instagram.maxCollaborators` (3), on photo, carousel and
  Reels only, never on Story. Usernames are sent lowercase without `@`.
- Limits:
  - Story video: 3–60 s.
  - Carousel: 2–20 items (`SOCIAL_LIMITS`).
  - API posts per 24 h: read live from `content_publishing_limit` (`quota_total`, usually 100).
- Media links:
  - valid for 2 h (`MEDIA_LINK_TTL_MS = 7_200_000`);
  - only keys starting with `content/`, `renders/` or `social/`, never containing `..`;
  - built from `PUBLIC_APP_URL`, else `ORIGIN`; it must be `https://`;
  - always served by our route, even when storage is a bucket.
- Images go to Meta as JPEG.
  - A feed or carousel image taller than 4:5 is widened to exactly 4:5 (1080×1440 →
    1152×1440).
  - The added strip on each side is filled with the average colour of that side's outermost
    pixel column. The spec says "median"; the average is used, as allowed by "left to the
    builder".
  - Nothing is cropped or scaled down.
  - Story images are converted to JPEG but not padded.
- Not retried on connect: held targets. "Coba lagi semua" stays the only way to send them.
- Any error or timeout after `media_publish` was sent → `outcome: "uncertain"`, so the target
  goes to `needs_action` and is never retried by itself.
- Copy (Indonesian, plain), used exactly as written:
  - "Token Meta kedaluwarsa atau dicabut. Hubungkan ulang dengan token baru."
  - "Kuota API Instagram 24 jam habis; dicoba lagi otomatis."
  - "Story lewat API hanya untuk akun Instagram Business. Ubah jenis akun di aplikasi Instagram (Pengaturan → Jenis akun)."
  - "Musik/Facebook dilewati: tidak tersedia lewat token Meta."
  - "Terhubung lewat token Meta"
  - "Token ini tidak terhubung ke Halaman Facebook mana pun yang punya akun Instagram profesional."
- UI follows `apps/web/DESIGN.md`. New patterns go into DESIGN.md with its `updated:` date bumped.
- `cd apps/web && bun run check` must report 0 errors and 0 warnings.
- Screens are checked at 375/768/1440, light and dark.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A long caption with line breaks, emoji, `#` and `&`** (2,200 chars) must reach Meta
   unchanged. That means a POST form body, never a query string. Pinned in Task 3
   (`caption travels in the form body unchanged`).
2. **A container that never reaches FINISHED** within the poll limit must end as `failed`, not
   `uncertain`, because `media_publish` was never sent. Pinned in Task 3
   (`container stuck in progress fails without publishing`).
3. **A pasted token with spaces, line breaks or a `Bearer ` prefix** must still work. Pinned in
   Task 2 (`token is cleaned before use`).
4. **Collaborators typed as `@NgobrolinKultur, @x`** must be sent as `["ngobrolinkultur","x"]`.
   Pinned in Task 3 (`collaborators normalised`).
5. **`PUBLIC_APP_URL` and `ORIGIN` missing or `http://`** must make the target `failed` with a
   clear message before any Meta call. Pinned in Task 5 (`no public https base fails before Meta`).

---

### Task 1: Signed media links and their public route

**Files:**
- Create: `packages/publishing/src/media-link.ts`
- Modify: `packages/publishing/src/index.ts` (export it)
- Create: `apps/web/src/routes/api/social/media/[token]/[name]/+server.ts`
- Modify: `apps/web/src/hooks.server.ts` (public: `pathname.startsWith("/api/social/media/")`,
  with a comment)
- Test: `tests/meta_media_link.test.ts`

**Interfaces:**
- Produces:
  - `MEDIA_LINK_TTL_MS: number`
  - `MEDIA_LINK_PREFIXES: readonly string[]`
  - `signMediaLink(storageKey: string, now: Date, env?: Env): string`: token
    `<payloadB64url>.<sigB64url>`. The payload is JSON `{ k, e }`, where `e` is the expiry in epoch
    seconds. It throws `Error` for a disallowed key.
  - `readMediaLink(token: string, now: Date, env?: Env): string | null`: the storage key, or
    null when the token is invalid, tampered with or expired.
  - `mediaLinkUrl(storageKey: string, now: Date, env?: Env): string`:
    `${base}/api/social/media/${token}/${basename}`. It throws
    `MediaLinkConfigError("PUBLIC_APP_URL harus diisi alamat https:// aplikasi ini.")` when there
    is no https base.
  - The HMAC key is `HMAC-SHA256(secretsKeys(env).current, "ngomten-media-link-v1")`. It must
    not fall back to the old key.
  - `Env = Record<string, string | undefined>`.

- [ ] **Step 1: Write the failing tests** in `tests/meta_media_link.test.ts`:
  - `round trip within two hours`: sign `renders/a/b.png` at NOW; `readMediaLink` at NOW + 119
    min returns the key, and at NOW + 121 min returns `null`.
  - `tampered payload or signature is refused`: flip one character in each half → `null`.
  - `other secrets key refuses`: verify with
    `SOCIAL_SECRETS_KEY = Buffer.alloc(32, 9).toString("base64")` → `null`.
  - `only known prefixes`: `signMediaLink("branding/x.png")` and `("social/../etc/passwd")` throw;
    `content/`, `renders/` and `social/` keys sign.
  - `url uses PUBLIC_APP_URL, else ORIGIN, https only`:
    - `{PUBLIC_APP_URL:"https://a.example/"}` → starts `https://a.example/api/social/media/` and
      ends `/b.png`;
    - `{ORIGIN:"https://o.example"}` → `https://o.example/…`;
    - `{PUBLIC_APP_URL:"http://a.example"}` and `{}` → throws `MediaLinkConfigError`.

- [ ] **Step 2: Run them to see them fail.** `nice -n 10 bun test tests/meta_media_link.test.ts`.
  Expected: FAIL (module not found).

- [ ] **Step 3: Implement `media-link.ts`.** Use `node:crypto` `createHmac` and
  `timingSafeEqual`. Export it from `index.ts`.

- [ ] **Step 4: Implement the route** `GET` in `[token]/[name]/+server.ts`:
  - `readMediaLink(params.token, new Date())` → 404 on null, and 404 when
    `!(await storage.exists(key))`.
  - Otherwise return `storageResponse(...)`, the same helper and range handling
    `/api/storage/[...path]` uses, with `Cache-Control: private, max-age=0, no-store`.
  - `name` is ignored.

- [ ] **Step 5: Run the tests and see them pass.** Run the same command again. Expected: PASS.
  Also `cd apps/web && bun run check` → 0/0.

- [ ] **Step 6: Commit.** Message: `Social: 2-hour signed media links for Meta (/api/social/media)`.

### Task 2: Meta Graph client and token inspection

**Files:**
- Create: `packages/publishing/src/meta.ts`
- Modify: `packages/publishing/src/index.ts` (export it), and its header comment (the Graph path
  is back, as the official route)
- Modify: `tests/core.test.ts` (remove the `graph.instagram.com` prototype test and its imports
  if unused)
- Modify: `UPDATES.md` (under §18: "Diganti oleh desain 21 Des 2026:
  docs/superpowers/specs/2026-12-21-meta-token-publishing-design.md")
- Test: `tests/meta_graph.test.ts`

**Interfaces:**
- Produces:
  - `META_GRAPH_DEFAULT_VERSION = "v25.0"`.
  - `META_REQUIRED_SCOPES = ["instagram_basic","instagram_content_publish","pages_show_list","pages_read_engagement"]`.
  - `interface MetaDeps { fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; now?: () => Date; env?: Env }`
  - `class MetaGraphError extends Error { code: number; subcode: number | null; type: string | null; httpStatus: number; body: unknown /* tokens masked */ }`
  - `class MetaNetworkError extends Error {}`, for no response or a timeout.
  - `cleanMetaToken(raw: string): string`: trims, drops a leading `Bearer `, and removes all
    whitespace.
  - `metaGraph(token: string, deps?: MetaDeps): { get<T>(path: string, params?: Record<string,string>): Promise<T>; post<T>(path: string, params: Record<string,string>): Promise<T> }`
    - GET puts `access_token` in the query.
    - POST sends `application/x-www-form-urlencoded`, with `access_token` in the body.
    - Timeout: 30 s per call.
  - `interface MetaInstagramChoice { igUserId: string; username: string; pageId: string; pageName: string; pageAccessToken: string }`
  - `interface MetaTokenReport { expiresAt: Date | null; scopes: string[]; missingScopes: string[]; accounts: MetaInstagramChoice[] }`
  - `inspectMetaToken(token: string, deps?: MetaDeps): Promise<MetaTokenReport>`
    - It calls `GET /debug_token?input_token=<t>`. `data.expires_at` of 0 means `null`.
      `data.scopes` gives the scopes.
    - It calls `GET /me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=100`.
    - Pages without `instagram_business_account` are skipped.
    - When `debug_token` itself errors, it still calls `/me/accounts`, with `expiresAt: null` and
      `scopes: []`.
    - It throws `MetaGraphError` only when `/me/accounts` fails.
  - `metaTokenExpiry(token: string, deps?: MetaDeps): Promise<Date | null>`: `debug_token` on a
    single token. 0 or an error means `null`.
  - `interface MetaSecret { method: "meta_token"; pageAccessToken: string; pageId: string; igUserId: string; graphVersion: string }`
  - `isMetaSecret(value: unknown): value is MetaSecret`

- [ ] **Step 1: Write the failing tests** in `tests/meta_graph.test.ts`, using a fake `fetch`
  that records `(url, init)` and answers from a table:
  - `token is cleaned before use`:
    `cleanMetaToken("  Bearer EAAB\nxyz \t")` → `"EAABxyz"`.
  - `GET puts the token in the query, POST in the body`:
    - the recorded GET URL contains `access_token=T`;
    - the POST URL contains no `access_token`;
    - the POST body (URLSearchParams) has `access_token=T`;
    - the content type is form-urlencoded;
    - the version path is `/v25.0/` by default and `/v26.0/` with
      `env.META_GRAPH_API_VERSION="v26.0"`.
  - `Graph error becomes MetaGraphError with the token masked`:
    - the answer is 400
      `{error:{message:"Invalid OAuth access token - Cannot parse access_token T",type:"OAuthException",code:190,error_subcode:463}}`;
    - the result is `code 190`, `subcode 463`;
    - `JSON.stringify(err.body)` and `err.message` don't contain `"T"` as a token value (use the
      token `"EAAsecretTOKEN"` and assert `not.toContain("EAAsecretTOKEN")`).
  - `inspect lists linked Instagram accounts and missing scopes`:
    - `debug_token` gives `expires_at: 0` and scopes `["instagram_basic","pages_show_list"]`;
    - `/me/accounts` gives 2 pages, one with `instagram_business_account:{id:"178",username:"mokultur"}`;
    - the result is `accounts.length 1`, `accounts[0]` = `{igUserId:"178", username:"mokultur", pageId, pageName, pageAccessToken}`,
      `expiresAt null`, and
      `missingScopes ["instagram_content_publish","pages_read_engagement"]`.
  - `inspect still works when debug_token is refused`.
  - `network failure is MetaNetworkError`: fetch rejects → `MetaNetworkError`.

- [ ] **Step 2: Run them to see them fail.** `nice -n 10 bun test tests/meta_graph.test.ts`.
  Expected: FAIL.

- [ ] **Step 3: Implement `meta.ts`** (the client part) with the signatures above. Masking:
  deep-clone the parsed body, replacing every string equal to the token, and every `access_token`
  field, with `"***"`. Do the same for the message.

- [ ] **Step 4: Clean up the old prototype test and UPDATES.md** as listed under Files.

- [ ] **Step 5: Run the tests and see them pass.** `nice -n 10 bun test tests/meta_graph.test.ts tests/core.test.ts`.
  Expected: meta_graph PASS. core.test has no Graph test left; its other failures are the ones
  that were already there (`supportsOutput` import).

- [ ] **Step 6: Commit.** Message: `Publishing: Meta Graph client and token inspection`.

### Task 3: Publishing through Meta (containers, polling, errors, quota)

**Files:**
- Modify: `packages/publishing/src/meta.ts`
- Test: `tests/meta_publish.test.ts`

**Interfaces:**
- Consumes: `metaGraph`, `MetaGraphError`, `MetaNetworkError`, `MetaSecret` (Task 2),
  `ServicePublishResult` (`service.ts`).
- Produces:
  - `interface MetaMedia { url: string; type: "image" | "video" }`
  - `interface MetaPublishInput { kind: "photo" | "carousel" | "video" | "reels" | "story"; media: MetaMedia[]; caption: string; collaborators: string[] }`
  - `type MetaPublishResult = ServicePublishResult & { storyUnsupported?: boolean; graphError?: unknown }`
  - `publishWithMeta(secret: MetaSecret, input: MetaPublishInput, deps?: MetaDeps & { pollTimeoutMs?: number }): Promise<MetaPublishResult>`
    - The default `pollTimeoutMs` is 900_000.
    - The poll interval is 5_000 ms when all media is images, and 10_000 ms otherwise.
    - It uses the `deps.sleep` the tests pass.
  - `metaQuota(secret: MetaSecret, deps?: MetaDeps): Promise<{ used: number; limit: number }>`:
    `GET /{ig}/content_publishing_limit?fields=config,quota_usage`, reading
    `data[0].quota_usage` and `data[0].config.quota_total` (100 when absent).
  - `classifyMetaError(error: unknown, kind: MetaPublishInput["kind"], publishSent: boolean): MetaPublishResult`

**Container calls** (all `POST /{igUserId}/media` unless noted):

| kind | params |
|---|---|
| photo | `image_url`, `caption`, `collaborators` (JSON array string, only when non-empty) |
| carousel | each item: `is_carousel_item=true` plus `image_url`, or `media_type=VIDEO` + `video_url`; then the parent: `media_type=CAROUSEL`, `children` (comma-joined ids), `caption`, `collaborators` |
| reels, video | `media_type=REELS`, `video_url`, `caption`, `share_to_feed=true`, `collaborators` |
| story | `media_type=STORIES`, then `image_url` or `video_url`; never caption or collaborators |

Then:
1. Poll each container (and each carousel child before the parent) with
   `GET /{id}?fields=status_code,status`.
2. `POST /{ig}/media_publish` with `creation_id`.
3. `GET /{mediaId}?fields=permalink,shortcode`.
4. Return `{ outcome: "published", result: { id: mediaId, code: shortcode, url: permalink } }`.

**Classification** (`classifyMetaError`):
- `MetaGraphError` code 190, or `type === "OAuthException"` with code 102 →
  `{ outcome: "account", accountStatus: "needs_login", message: "Token Meta kedaluwarsa atau dicabut. Hubungkan ulang dengan token baru." }`.
- Codes 4, 17, 32 or 613, or subcode 2207042 → `{ outcome: "retry", message: "Kuota API Instagram 24 jam habis; dicoba lagi otomatis." }`.
- For `kind === "story"`, a message matching `/business/i` →
  `{ outcome: "failed", storyUnsupported: true, message: <the Story copy from Global Constraints> }`.
- When `publishSent` is true, any error → `{ outcome: "uncertain", message: "Instagram tidak menjawab jelas setelah perintah tayang. Cek profil sebelum mencoba lagi." }`.
- `MetaNetworkError` before publish → `{ outcome: "retry", message: "Instagram (API Meta) tidak bisa dihubungi; dicoba lagi otomatis." }`.
- Any other Graph error before publish → `{ outcome: "failed", message: "Instagram menolak post ini: " + error_user_msg || message }`.
- Every result except `published` carries `graphError` (masked body) when there was one.

- [ ] **Step 1: Write the failing tests** in `tests/meta_publish.test.ts`. Use a scripted fake
  Graph keyed by `METHOD path` that records calls, and `sleep: async () => {}`:
  - `photo with collaborators: create, poll, publish, permalink`:
    - calls in order: `POST /178/media` (body `image_url`, `caption`,
      `collaborators=["ngobrolinkultur"]`), `GET /C1` ×2 (IN_PROGRESS, FINISHED),
      `POST /178/media_publish` (`creation_id=C1`), `GET /M1`;
    - the result is published with `url` = the permalink.
  - `collaborators normalised`: input `["@NgobrolinKultur","x"]` → body
    `collaborators` = `["ngobrolinkultur","x"]`.
  - `caption travels in the form body unchanged`: a 2,200-char caption with `\n`, emoji, `#`
    and `&` → `new URLSearchParams(body).get("caption") === caption`, and no call URL contains
    `caption=`.
  - `carousel: children first, then the parent`:
    - 3 media (2 images + 1 video) → 3 child POSTs (the video child has `media_type=VIDEO`);
    - each child is polled;
    - the parent POST has `media_type=CAROUSEL` and `children=K1,K2,K3`.
  - `reels shares to feed`: the body has `media_type=REELS`, `share_to_feed=true`, `video_url`.
  - `story never sends caption or collaborators`: kind story with
    collaborators `["x"]` and caption `"hi"` → the body has `media_type=STORIES` and no
    `caption` / `collaborators` keys.
  - `container stuck in progress fails without publishing`: always IN_PROGRESS,
    `pollTimeoutMs: 20_000`, fake `now` advancing 10 s per sleep → `outcome "failed"`, and no
    `media_publish` call.
  - `container ERROR fails with Meta's status text`: `status_code: "ERROR"`,
    `status: "Error: Media download has failed."` → failed, and the message contains
    `Media download has failed`.
  - `expired token holds the account`: a 190 on the create → `outcome "account"`, `needs_login`.
  - `rate limit retries`: code 4 → `outcome "retry"`.
  - `story on a non-Business account`: a story create error with message
    `"The user is not an Instagram Business account"` → failed + `storyUnsupported: true`.
  - `error after media_publish is uncertain`: `media_publish` answers 500 or the network fails
    → `outcome "uncertain"`.
  - `quota read`: `{data:[{quota_usage:12,config:{quota_total:100}}]}` → `{used:12, limit:100}`.

- [ ] **Step 2: Run them to see them fail.** `nice -n 10 bun test tests/meta_publish.test.ts`.
  Expected: FAIL.

- [ ] **Step 3: Implement `publishWithMeta`, `metaQuota` and `classifyMetaError`** as specified
  above.

- [ ] **Step 4: Run the tests and see them pass.** Run the same command again. Expected: PASS.

- [ ] **Step 5: Commit.** Message: `Publishing: post through Meta (containers, polling, error classes, quota)`.

### Task 4: JPEG preparation with 4:5 padding (ffmpeg)

**Files:**
- Create: `apps/worker/src/meta-media.ts`
- Test: `tests/meta_media_prep.test.ts`

**Interfaces:**
- Consumes: `runRenderProcess` (`apps/video-renderer/src/process.ts`), which returns stdout as a
  string. For raw bytes, use `Bun.spawn` directly in this module.
- Produces:
  - `prepareMetaJpeg(inputPath: string, outputPath: string, opts: { padTo45: boolean }): Promise<{ width: number; height: number; padded: number }>`
    - `padded` is the strip width per side, 0 when no padding was added.
    - Reads the size with `ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0`.
    - When `padTo45` is set and `width / height < 0.8 - 0.001`, the target width is
      `Math.ceil(height * 0.8 / 2) * 2`, and `padded = (targetW - width) / 2`.
      For 1080×1440 this gives 1152 and 36.
    - Edge colours: for each side, `ffmpeg -i in -vf crop=1:ih:<x>:0,scale=1:1:flags=area -f rawvideo -pix_fmt rgb24 -`
      gives 3 bytes, where x is 0 for the left side and `iw-1` for the right.
    - Output filter:
      `pad=<W>:ih:<padded>:0:color=0x<L>,drawbox=x=<W-padded>:y=0:w=<padded>:h=ih:color=0x<R>:t=fill`.
      Without padding there is no filter.
    - Encode with `-q:v 2 -pix_fmt yuvj420p`. Always write JPEG.

- [ ] **Step 1: Write the failing tests** in `tests/meta_media_prep.test.ts`. Generate the
  inputs with ffmpeg in a temp dir:
  - a 1080×1440 PNG whose left half is `0xFF0000` and right half is `0x0000FF`:
    `color=c=red:s=540x1440` and `color=c=blue:s=540x1440` joined with `hstack`.
  - `3:4 is padded to 4:5 with each side's own colour`:
    - the result is `{width:1152, height:1440, padded:36}`;
    - ffprobe on the output gives 1152×1440, codec `mjpeg`;
    - the pixel at (5, 720) is red within ±12 per channel, and the pixel at (1146, 720) is blue
      within ±12 (read with the same crop/scale rawvideo trick).
  - `4:5 stays as it is`: 1080×1350 in → 1080×1350 out, `padded 0`.
  - `story images are not padded`: 1080×1920 with `padTo45:false` → 1080×1920 JPEG.

- [ ] **Step 2: Run them to see them fail.** `nice -n 10 bun test tests/meta_media_prep.test.ts`.
  Expected: FAIL.

- [ ] **Step 3: Implement `prepareMetaJpeg`** as specified.

- [ ] **Step 4: Run the tests and see them pass.** Run the same command again. Expected: PASS.

- [ ] **Step 5: Commit.** Message: `Worker: JPEG for Meta, 3:4 padded to 4:5 with edge colours`.

### Task 5: Worker branch for token accounts, and the Story after the post

**Files:**
- Create: `apps/worker/src/social-meta.ts`
- Modify: `apps/worker/src/social.ts`:
  - `TargetBundle.account` gains `connection: string | null`;
  - the carousel pause only applies when `connection !== "meta_token"`;
  - branch to `publishViaMeta`;
  - `queueStoryShare(bundle, mediaId, mode)`;
  - `databaseSocialRepo` gets `load` (reads `metadata.connection`), `prepareMetaImages` and
    `markStoryUnsupported`.
- Modify: `tests/social_publish.test.ts`: the existing `bundle()` gets `connection: null`, and a
  new `describe("Meta token accounts")` is added.

**Interfaces:**
- Consumes:
  - `publishWithMeta`, `metaQuota`, `isMetaSecret`, `MetaSecret`, `MetaPublishResult` (Task 3);
  - `mediaLinkUrl`, `MediaLinkConfigError` (Task 1);
  - `prepareMetaJpeg` (Task 4).
- Produces:
  - In `SocialRepo`:
    - `prepareMetaImages?(target: TargetBundle["target"], files: Array<{ storageKey: string; mimeType?: string }>, opts: { padTo45: boolean }): Promise<{ files: Array<{ storageKey: string; type: "image" | "video" }>; cleanup: () => Promise<void> }>`.
      Image copies are stored at `social/<ws>/meta_<targetId>_<n>.jpg`. `cleanup` deletes them.
    - `markStoryUnsupported?(accountId: string): Promise<void>`: merges
      `metadata.storyUnsupported = true` and keeps the other keys.
    - `queueStoryShare?(bundle: TargetBundle, mediaId: string, mode: "sticker" | "same"): Promise<void>`.
      Existing callers pass `"sticker"`.
  - `SocialDeps.meta?: { publish: typeof publishWithMeta; quota: typeof metaQuota; link: (storageKey: string) => string }`.
    `createSocialDeps()` fills in the real ones, with
    `link = (key) => mediaLinkUrl(key, new Date())`.
  - `publishViaMeta(bundle: TargetBundle, secret: MetaSecret, deps: SocialDeps): Promise<{ result: MetaPublishResult; note?: string } | { deferUntil: Date; message: string }>`

**Behaviour of `publishViaMeta`:**
1. Quota: when `quota.used >= quota.limit`, defer until `recentPublishes(account, now - 24h).oldest + 24h`.
   If there is no oldest, defer until now + 1 h. The message is the quota copy.
2. Pick the files:
   - Story targets use `options.storyFile`, with type from `options.storyMediaType`, else from
     the extension.
   - Other targets use `post.media.files`.
3. Prepare the images with `prepareMetaImages`:
   - `padTo45` is true for photo and carousel, and false for story.
   - Video keys pass through unchanged.
4. Link every key with `deps.meta.link`. A `MediaLinkConfigError` →
   `{ result: { outcome: "failed", message: error.message } }`.
5. Collaborators come from `options.collaborators`. `coauthorUserIds` is ignored.
6. When the options carry `music` or `shareToFacebook`, set
   `note = "Musik/Facebook dilewati: tidak tersedia lewat token Meta."`.
7. `cleanup()` runs in `finally`, after `publish` returns or throws.

**In `publishTarget`:**
- `{ deferUntil }` → `updateTarget(error)` + `enqueue(at)`. Return `"defer:quota"`.
- A target that is not published stores `responseMetadata.graph = result.graphError` when it is
  present (already masked).
- An expired token is found at the first publish after expiry (190). The existing
  `account_needs_login` push covers it; there is no separate timer (Claude's call).
- `result.storyUnsupported` → `markStoryUnsupported(account.id)`.
- When published, `responseMetadata` includes `note` when set.
- The Story after the post: when `connection === "meta_token"`, call
  `queueStoryShare(bundle, result.result.id, "same")`.

**`databaseSocialRepo.queueStoryShare` with mode `"same"`:**
- When the first file is a video with `duration <= 60`, the options are
  `{ kind: "story", storyOf, storyFile: file.storageKey, storyMediaType: "video" }`.
- Otherwise render the card as today, with options
  `{ kind: "story", storyOf, storyFile: <card key>, storyMediaType: "image" }`, with no
  `shareMediaPk` and no `sticker`.

- [ ] **Step 1: Write the failing tests** in `describe("Meta token accounts")`. Use a token
  bundle (`connection: "meta_token"`, secret
  `{method:"meta_token", pageAccessToken:"EAAsecret", pageId:"P", igUserId:"178", graphVersion:"v25.0"}`)
  and a fake `deps.meta`:
  - `token account goes to Meta, not the social service`:
    - `log.calls` (service) is empty;
    - `meta.publish` gets `kind "photo"` and media
      `[{url:"https://x/api/social/media/T/…", type:"image"}]`;
    - the target ends published with the URL.
  - `carousel is not paused for token accounts`: kind carousel → published. The same bundle with
    `connection: null` still returns `"fail:carousel-paused"`.
  - `quota used up defers`: quota `{used:100, limit:100}`, and recentPublishes over 24 h with
    oldest NOW - 23h → enqueued at NOW + 1h. Returns `"defer:quota"`. `meta.publish` is not
    called.
  - `music and Facebook share are skipped with a note`: options
    `{kind:"photo", music:{…}, shareToFacebook:true, collaborators:["a"]}` →
    publish gets `collaborators ["a"]`, and the published `responseMetadata.note` equals the
    note copy.
  - `Story after the post uses "same" mode`: options `{kind:"reels", shareToStory:true}` →
    `queueStoryShare` is called with mode `"same"`.
  - `story refused as non-Business marks the account`: publish returns
    `{outcome:"failed", storyUnsupported:true, message}` → `markStoryUnsupported("sa_1")` is
    called and the target fails with that message.
  - `no public https base fails before Meta`: `link` throws `MediaLinkConfigError` → the target
    fails with that message and `meta.publish` is not called.
  - `expired token holds the post`: publish returns `{outcome:"account", accountStatus:"needs_login"}`
    → the target is `needs_action` and the account is `needs_login`.
  - `secret never reaches stored metadata`: after any outcome,
    `JSON.stringify(log.targets)` and `JSON.stringify(log.accounts.filter(a => !a.secretData))`
    don't contain `"EAAsecret"`.
  - `prepared copies are cleaned up even when Meta throws`.

- [ ] **Step 2: Run them to see them fail.** `nice -n 10 bun test tests/social_publish.test.ts`.
  Expected: the new tests FAIL and the old ones still PASS.

- [ ] **Step 3: Implement `social-meta.ts` and the changes to `social.ts`** as specified. Wire
  `databaseSocialRepo.prepareMetaImages` with `localCopy` → `prepareMetaJpeg` → `storage.putFile`.

- [ ] **Step 4: Run the tests and see them pass.** `nice -n 10 bun test tests/social_publish.test.ts tests/meta_*.test.ts`.
  Expected: PASS.

- [ ] **Step 5: Commit.** Message: `Worker: publish token accounts through Meta; same media on Story after the post`.

### Task 6: Connecting with a token (server), and post rules per connection

**Files:**
- Create: `apps/web/src/lib/server/meta-connect.ts`
- Create: `apps/web/src/routes/api/social/instagram/token/+server.ts`
- Modify: `apps/web/src/lib/server/social-accounts.ts`:
  - `InstagramSecret` → union with `MetaSecret`;
  - `saveConnectedAccount` gets an optional `extra: { metadata?: Record<string, unknown>; credentialExpiresAt?: Date | null }`.
    It merges the metadata over the existing value, sets `connection` (`"session"` for the
    other methods), and clears `storyUnsupported`.
  - `SOCIAL_ACCOUNT_PUBLIC_FIELDS` adds `credentialExpiresAt`.
- Modify: `packages/shared/src/social-limits.ts`:
  `validateSocialMedia(platform, kind, files, caption, opts?: { connection?: string | null })`.
  The carousel pause applies only when `opts?.connection !== "meta_token"`.
- Modify: `apps/web/src/lib/server/social-posts.ts`:
  - pass the account's `metadata.connection` to `validateSocialMedia`;
  - for token accounts, skip `/ig/resolve-users`: check the format only (existing regex) and
    store `collaborators` normalised lowercase without `@`;
  - refuse a Story for an account with `storyUnsupported` (Story copy).
- Modify: `apps/web/src/routes/publishing/+page.server.ts`:
  - expose `metaToken: process.env.SOCIAL_META_TOKEN === "1"`;
  - for a token account, also expose `metaQuota: { used, limit } | null` from `metaQuota()`,
    with a 3 s timeout (`AbortSignal.timeout`). Any error gives `null`, and the page still loads.
- Modify: `docs/social-publishing.md`: add a "Token Meta (API resmi)" section covering the
  token kinds, scopes, the Business requirement, links, limits and the switch.
- Modify: `.env.example`: add `SOCIAL_META_TOKEN=` and `META_GRAPH_API_VERSION=`.
- Test: `tests/meta_connect.test.ts`, plus new cases in `tests/social_publish.test.ts`
  (`describe("media limits")`).

**Interfaces:**
- Consumes: `cleanMetaToken`, `inspectMetaToken`, `metaTokenExpiry`, `MetaGraphError`,
  `MetaNetworkError`, `MetaSecret` (Task 2).
- Produces:
  - `lookupMetaToken(raw: string, deps?: MetaDeps): Promise<{ accounts: Array<{ igUserId: string; username: string; pageName: string }>; missingScopes: string[]; expiresAt: string | null; problem: string | null }>`.
    It never returns page tokens. `problem` is the "no linked account" copy when `accounts` is
    empty.
  - `connectMetaAccount(workspaceId: string, raw: string, igUserId: string, deps?: MetaDeps): Promise<{ id: string; username: string; expiresAt: string | null }>`.
    - It re-runs the inspection.
    - It picks the matching choice, or throws `MetaConnectError("Akun Instagram itu tidak ada di token ini.")`.
    - It calls `metaTokenExpiry(pageAccessToken)`.
    - It saves via `saveConnectedAccount(workspaceId, "instagram", { username, fullName: pageName, userId: igUserId }, secret, { metadata: { connection: "meta_token", pageName }, credentialExpiresAt })`.
    - It never touches held targets.
  - Route `POST /api/social/instagram/token`:
    - Guarded by `requireWorkspaceAdmin`, `isSameOrigin`, `requireSecrets` and
      `rateLimited(LIMITS…)`, like `/api/social/instagram/import`.
    - Answers 404 when `SOCIAL_META_TOKEN !== "1"`.
    - The body is `{ token: string, igUserId?: string }`.
    - Without `igUserId` it returns `lookupMetaToken`. With it, `connectMetaAccount`.
    - `MetaGraphError` code 190 → 400 "Token tidak valid atau sudah kedaluwarsa."
    - `MetaNetworkError` → 503 "Meta tidak bisa dihubungi. Coba lagi."

- [ ] **Step 1: Write the failing tests:**
  - `tests/meta_connect.test.ts`, with a fake fetch:
    - `lookup returns accounts without page tokens`: the response JSON doesn't contain the page
      token string.
    - `lookup with no linked account explains why`: `problem` equals the copy.
    - `connect picks the chosen account and stores a meta secret`: stub `saveConnectedAccount`
      through a `deps.save` injection, if needed, to avoid the DB.
      - The secret saved is `{method:"meta_token", pageAccessToken:"PAGETOKEN", pageId, igUserId:"178", graphVersion:"v25.0"}`.
      - The metadata is `{connection:"meta_token", pageName}`.
    - `connect refuses an id the token doesn't reach`.
  - `tests/social_publish.test.ts`, `describe("media limits")`:
    - `carousel pause only for session accounts`:
      - `validateSocialMedia("instagram","carousel",[img,img],"x")` → pause message;
      - with `{connection:"meta_token"}` → `[]`.

- [ ] **Step 2: Run them to see them fail.** `nice -n 10 bun test tests/meta_connect.test.ts tests/social_publish.test.ts`.
  Expected: the new tests FAIL.

- [ ] **Step 3: Implement** `meta-connect.ts`, the route, and the changes to
  `social-accounts.ts`, `social-limits.ts`, `social-posts.ts` and `+page.server.ts` as specified.
  Write the docs and `.env.example` entries.

- [ ] **Step 4: Run the tests and see them pass.** Run the same command again, then
  `cd apps/web && bun run check`. Expected: PASS, and 0/0.

- [ ] **Step 5: Commit.** Message: `Social: connect Instagram with a Meta token; carousel and collaborator rules per connection`.

### Task 7: Screens: the "Token Meta" tab, the account card, and the post form

**Files:**
- Modify: `apps/web/src/routes/publishing/+page.svelte`
- Modify: `apps/web/src/lib/components/publish/PostComposer.svelte`
- Modify: `apps/web/DESIGN.md` (bump `updated:`; note the "connection method" line on account
  cards and the hidden-option note in the composer, if these are new patterns)

**Interfaces:**
- Consumes: `POST /api/social/instagram/token` (Task 6), `data.metaToken` (Task 6), and the
  account fields `metadata.connection`, `metadata.storyUnsupported`, `credentialExpiresAt`.

**Behaviour:**
- **Connect dialog.** `igMode` gains `"token"`, which is the first tab and the default when
  `data.metaToken` is on. Labels: `[["token","Token Meta"],["window","Login di jendela"],["session","Tempel session"],["password","Password"]]`.
  1. A `Textarea` for the token (`autocomplete="off"`, `spellcheck=false`) and "Periksa token".
  2. Then a list of accounts (`@username · pageName`, radio; preselected when there is one),
     the missing scopes (when there are any), the expiry ("Berlaku sampai …" or "Tidak
     kedaluwarsa"), and "Hubungkan".
  3. When the workspace already has a different Instagram username connected, "Hubungkan"
     first asks through the page's existing confirm dialog:
     "Ganti @lama dengan @baru di <workspace>?"
  4. On success: toast `Instagram @x terhubung ke <workspace> lewat token Meta.`
  5. The token field is cleared when the dialog closes and after success.
- **Account card** (token accounts):
  - `dt` "Cara terhubung", `dd` "Terhubung lewat token Meta";
  - `dt` "Token berlaku", `dd` `when(credentialExpiresAt)` or "Tidak kedaluwarsa";
  - an amber line when the expiry is within 7 days: "Token berakhir dalam N hari. Siapkan token baru.";
  - `dt` "Kuota API 24 jam", `dd` `"<used>/<limit> post"`, when `data.metaQuota` is set;
  - `storyUnsupported` → the Story copy, as an amber line;
  - the "Proxy" row is hidden.
  - The unofficial-API `Alert` shows only when some connected account is not a token account.
- **Composer** when `igAccount.metadata?.connection === "meta_token"`:
  - Music, "Bagikan juga ke Facebook" and its Page picker are not rendered.
  - One muted line where they were: "Lewat token Meta: musik Instagram dan bagikan ke Facebook tidak tersedia."
  - The "Eksperimental" badge is gone.
  - The Story-share help text becomes "Story berisi video/gambar yang sama dibuat otomatis setelah post tayang."
  - The carousel pause message is not shown.
  - `storyUnsupported` hides the "Story" kind button and the Story checkbox, and shows the Story
    copy once.

- [ ] **Step 1: Implement the dialog, card and composer changes** as specified, with the shadcn
  pieces DESIGN.md already uses (Tabs-like segmented buttons, `Textarea`, `RadioGroup` or
  native radios as the file already does).

- [ ] **Step 2: Type check.** `cd apps/web && bun run check`. Expected: 0 errors, 0 warnings.

- [ ] **Step 3: Browser check** against a local preview on :3006 with `SOCIAL_META_TOKEN=1`,
  using the deploy routine's preview approach:
  - `/publishing` with the dialog open on "Token Meta";
  - a token-account card (a seeded row with `metadata.connection="meta_token"`);
  - the composer for that account;
  - each at 375/768/1440, light and dark;
  - no horizontal overflow, and no console errors.

  Save the screenshots in the session scratchpad.

- [ ] **Step 4: Update DESIGN.md** where a new pattern was added, and bump `updated:`.

- [ ] **Step 5: Commit.** Message: `Akun publikasi: Token Meta tab and card; composer hides what the token can't do`.

### Task 8: Whole-branch check, deploy, first real posts

**Files:** none new (ops).

- [ ] **Step 1: Run the full suite.** `nice -n 10 bun test`. Expected: every new test passes.
  Failures are limited to the known list (5 preview-vs-MP4, 2 Mokultur render parity, News New
  template, `core.test` `supportsOutput` import). Compare by name with the same run on `main`.

- [ ] **Step 2: Type check.** `cd apps/web && bun run check`. Expected: 0/0.

- [ ] **Step 3: Merge and deploy.** Merge `meta-token-publishing` into `main` (fast-forward when
  possible) after confirming that the other session's uncommitted Android files in `~/ngomten`
  are untouched.
  - Add `SOCIAL_META_TOKEN=1` to `~/ngomten/.env`. Keep the `.env` backup.
  - Deploy with the usual routine: `NODE_OPTIONS=--max-old-space-size=2560`, build, swap,
    restart web, worker and social, then the smoke test.
  - Expected: smoke all OK, and `/publishing` shows the "Token Meta" tab.

- [ ] **Step 4: Check the token.** Bagas saves it in `~/.meta-token` (chmod 600). A one-off
  `bun` script calls `lookupMetaToken` and prints only usernames, page names, missing scopes and
  expiry. Expected: @mokultur listed and no missing scopes. If there are missing scopes, stop and
  tell Bagas.

- [ ] **Step 5: First real posts**, one at a time, with Bagas watching the profile:
  1. A photo with collaborator @ngobrolinkultur and Story after it. Expected: the post is
     published with a permalink, the collab invite arrives, and a Story appears. If the Story
     fails as non-Business, the account shows the reason.
  2. A Reels of 60 s or less with Story after it. Expected: the Story is the same video.
  3. A Bincang 3:4 carousel. Expected: a 4:5 carousel with thin edge-colour strips.

  After each, read the target row (`status`, `post_url`, `response_metadata`) and confirm that
  it has no token.

- [ ] **Step 6: Update the notes.** Update the memory (`mokusocial-social-publishing.md`) and
  `docs/social-publishing.md` with what really happened. Push only when Bagas asks.
