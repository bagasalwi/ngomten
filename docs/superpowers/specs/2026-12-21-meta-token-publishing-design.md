# Instagram publishing with a Meta token (design)

Date: 21 Dec 2026 · Status: draft for Bagas's approval

## Why

Instagram publishing today goes through a logged-in session (instagrapi: "Login di jendela",
"Tempel session", "Password"). Those sessions keep ending: @mokultur has needed a new login since
24 Oct 2026, and carousels have been paused since then because every carousel killed the session.
Since 24 Oct every Instagram post was posted by hand and only marked in Ngomten.

Bagas has a Facebook/Meta token and wants Ngomten to post on its own through Meta's official
API. In his words: auto publish, collab, and "langsung Story". He chose what "langsung Story"
means: **the feed post or Reels (with its collaborators) goes out, and as soon as it is live
the same picture or video also goes to Story.**

## Goals

1. A workspace admin can connect the workspace's Instagram account with a Meta token instead of
   a session, in Akun publikasi (`/publishing`).
2. Posts for that account (photo, carousel, Reels, video feed, Story) go out through the
   official Instagram API (Content Publishing, Facebook Login variant, `graph.facebook.com`).
3. Collaborators work on photo, carousel and Reels posts (Meta's `collaborators`, up to 3 usernames).
4. "Bagikan juga ke Story setelah tayang" works for token accounts: after the feed post is
   live, a Story with the same media is posted automatically.
5. Carousels work again for token accounts. The pause stays for session accounts.
6. Everything that exists around publishing keeps working for token accounts: scheduling, the
   per-account throttle, held posts and "Coba lagi semua", push notifications, publication
   badges, and settling the post.

## Non-goals

- Posting to a Facebook Page (the API has no "also share to Facebook" for Instagram posts; a
  Page post would be a separate feature).
- Instagram music on posts, and the tappable post sticker on Stories: the API has neither.
- Tokens from "Instagram Login" (`graph.instagram.com`, `IGAA…`): collaborators are documented
  for Facebook Login only, and Bagas has a Facebook token.
- TikTok's official API, insights, comments.
- Refreshing tokens with the app secret (Bagas pastes a token that does not expire; see Constraints).
- Removing the session login methods: they stay for accounts that use them.

## Anti-goals (would make this a failure even if it works)

- A post published twice. Meta's flow has a create step and a publish step. When it is unclear
  whether the publish went through, the target waits for a person ("needs_action"), exactly like
  the session path does today.
- The token shown back in the UI, written to logs, or returned by any API.
- A public file link that never expires, or that can be turned into a link to another file.
- Breaking the session path for workspaces that keep using it.

## Constraints

- **Account type.** Meta allows Stories through the API only for **Business** accounts.
  Collaborators and feed posts also work for Creator accounts. When the connected account is
  not Business, the form says that Story is not available for it.
- **Token.** A Facebook Login user token that reaches a Facebook Page linked to the Instagram
  account. It needs `instagram_basic`, `instagram_content_publish`, `pages_show_list`,
  `pages_read_engagement` (and `business_management` when the Page sits in a Business Manager).
  - Short-lived user tokens last about 1 hour.
  - Long-lived user tokens last about 60 days.
  - A Page token taken from a long-lived user token, or a System User token, does not expire.
  - Ngomten stores the Page token it gets from `/me/accounts`, so a long-lived user token is enough.
- **Limits.**
  - Up to 100 API posts per account per rolling 24 h. One Meta page still says 50, so the code
    reads the live number from `/<ig-id>/content_publishing_limit`. A carousel counts as one.
  - Up to 3 collaborators (one Meta page says 5; keep `SOCIAL_LIMITS.instagram.maxCollaborators`).
  - Collaborators are not allowed on Stories.
  - A Story video is 3–60 s.
  - Carousels take 2–20 items (`SOCIAL_LIMITS`, from Meta's reference).
- **Photo shape.** The API takes feed photos from 4:5 to 1.91:1 and refuses anything taller with
  error 36003. The Instagram app takes 3:4, and 16 of the 37 designs render at 3:4 (1080 × 1440),
  including every Bincang feed and carousel design. They are padded to 4:5 (§3).
- **Media by URL.** Meta downloads every file from an HTTPS URL. Today post files under
  `social/<workspace>/…` are private to members (`/api/storage` checks membership). The app is
  behind Cloudflare at `mokusocial.mokultur.com`, so Meta's fetcher must get through.
- **Existing rules.**
  - One account per platform per workspace (`social_accounts_workspace_platform_unique`).
  - Workspace admins connect accounts.
  - Secrets are AES-GCM in `secret_data` (`SOCIAL_SECRETS_KEY`).
  - New JSON columns are read with `jsonObject()`.
  - UI follows `apps/web/DESIGN.md` and is checked at 375/768/1440, light and dark.
  - `bun run check` must report 0/0.
  - Verified changes get deployed (standing rule).

## Approaches considered

1. **Token as a 4th way to connect the Instagram account; Meta calls in TypeScript in the
   worker. Chosen.**
   - The account row stays `platform = "instagram"`. Its secret says how it is connected.
   - The worker branches on that.
   - The post form is unchanged, except that options a token cannot do are hidden.
   - Keeps the one-account rule, held posts, scheduling and throttling as they are.
2. **The same calls in the Python social service** (`/graph/publish`).
   - Same result for the user, but the service exists for the unofficial Python libraries.
   - Plain HTTPS calls are simpler and easier to test in the TypeScript worker.
   - It adds a hop for nothing. Not chosen.
3. **A separate "Instagram (API resmi)" account type next to the session account.**
   - Music would stay available through the session account.
   - But every post would need an account choice, the one-account rule would break, and it
     keeps alive the session that keeps dying. Not chosen.

Claude chose approach 1; Bagas talked about the result and left the how to Claude.

## Design

### 1. Connecting (Akun publikasi)

The Instagram connect dialog gets a 4th tab, **"Token Meta"** (first tab when the server has the
feature on). Flow:

1. The admin pastes the token. It is sent once over the existing authenticated API and never
   shown again.
2. The server checks it:
   - `GET /debug_token` (input = the token, access = the token) for validity, expiry and scopes;
     on refusal, `GET /me`.
   - `GET /me/accounts?fields=id,name,access_token,instagram_business_account{id,username}`
     for the Pages and their linked Instagram accounts.
3. The dialog lists the Instagram accounts found (`@username`, from Page *name*).
   - One account: preselect it.
   - None: say why, e.g. "Token ini tidak terhubung ke Halaman Facebook mana pun yang punya
     akun Instagram profesional". Also list the missing scopes.
4. On confirm, the server stores the secret below (encrypted) and upserts the workspace's
   Instagram account row.
   - `credential_expires_at` = the Page token's expiry (null = does not expire).
   - `metadata.connection = "meta_token"`, `metadata.pageName`.
   - `status = active`.
   - Held targets are **not** retried on connect. Some date from Oct 2026 and must not go out
     unasked. They stay on the card with "Coba lagi semua", as today.

Secret shape (encrypted, `secret_data`):

```json
{ "method": "meta_token", "pageAccessToken": "…", "pageId": "…", "igUserId": "…", "graphVersion": "v2x.0" }
```

Session secrets keep their current shape (no `method`, or `method: "session"`).

**Switching methods.** Connecting with a token replaces a session connection on the same row,
and a session login replaces a token. The username must match the existing row's username, or
the admin confirms the switch to a different account (same rule as today's reconnect).

**Account card.** A token account shows:
- "Terhubung lewat token Meta" and the expiry ("berlaku sampai 18 Feb 2027" or "tidak kedaluwarsa").
- "Story tidak tersedia: akun ini bukan Instagram Business", when Meta refused a Story for that
  reason (see §4).
- The 24 h API quota when known ("12/100 post API dalam 24 jam").

Seven days before expiry, the card warns, and the existing `account_needs_login` push goes out
once when it expires or Meta rejects it (OAuth error 190).

The alert on `/publishing` that warns about unofficial APIs is shown only for session-connected
accounts.

### 2. Publishing (worker)

`publishTarget()` stays the entry point. After the existing checks (workspace match, held
account, restricted pause, throttle):

- If `secret.method === "meta_token"` → `publishWithMeta()` (new module, e.g.
  `packages/publishing/src/meta.ts`). It returns the same `ServicePublishResult`, so `decide()`
  and everything after it is unchanged.
- Otherwise: the existing social-service call.
- The carousel pause check moves below the method branch, so it only applies to session
  accounts.

Before publishing, it reads `content_publishing_limit`. If no quota is left, the target is
queued again at the moment the oldest post leaves the window, with the message "Kuota API
Instagram 24 jam habis; dicoba lagi otomatis."

`publishWithMeta(kind, files, caption, options)` follows Meta's container flow:

| Kind | Container(s) | Notes |
|---|---|---|
| photo | `POST /{ig}/media` `image_url`, `caption`, `collaborators` | JPEG only: PNG/WebP renders are converted first (see §3). |
| carousel | one child per item (`is_carousel_item=true`, `image_url` or `media_type=VIDEO` + `video_url`), then the parent `media_type=CAROUSEL`, `children`, `caption`, `collaborators` | 2–10 items. |
| reels | `media_type=REELS`, `video_url`, `caption`, `collaborators`, `share_to_feed=true`, `thumb_offset` / `cover_url` when given | |
| video (feed) | Same as reels (Meta posts all feed videos as Reels now) | |
| story | `media_type=STORIES`, `image_url` or `video_url` | No caption, no collaborators. |

Then:
1. Poll `GET /{container}?fields=status_code,status` until `FINISHED`. Poll every 5 s for
   photos, every 10 s for video, up to 15 minutes in total. `ERROR`/`EXPIRED` → failed with
   Meta's status text.
2. `POST /{ig}/media_publish?creation_id=…`.
3. `GET /{media}?fields=permalink,shortcode` → `result: { id, code, url }`.

**Error mapping** (Graph errors → `ServicePublishResult.outcome`):

- Error 190 / OAuth: the token expired or was revoked → `account` with `accountStatus: "needs_login"`.
  The target is held, as today.
- Rate limits (4, 17, 32, 613, and the publishing-limit subcode) → `retry` after the window.
- Bad media (e.g. 36003 aspect ratio, 2207026 format, 9004 the file can't be fetched) → `failed`
  with a plain Indonesian message naming the file.
- Collaborator username not found → `failed` ("Akun kolaborator @x tidak ditemukan").
- Any error or timeout **after** `media_publish` was sent → `uncertain`. A person checks the
  profile; it is never retried by itself.
- Network failure before `media_publish` → `retry` (nothing was posted).

Raw Graph errors go into `response_metadata` with the token removed. The token is never logged.

**Targets queued before a switch** (Claude's call):
- A held or queued target created while the account used a session may carry options the token
  can't use: `music`, `shareToFacebook` and its Page, and `coauthorUserIds`.
- On the token path, `collaborators` (usernames, already stored) are used, and `music` and the
  Facebook share are left out.
- The published target gets the note "Musik/Facebook dilewati: tidak tersedia lewat token Meta"
  in `response_metadata.note`, which the publication badge already shows.
- The reverse switch (token → session) changes nothing: a queued carousel then meets the
  existing carousel pause message.

### 3. Short-lived public links for Meta

New route `GET /api/social/media/[token]`, listed as public in `hooks.server.ts`.
- `token` = base64url of `{ k: storageKey, e: expiresAtEpoch }` plus an HMAC-SHA256 signature.
  The signing key is derived from `SOCIAL_SECRETS_KEY` with a fixed label.
- Links are valid for 2 hours.
- The route refuses an expired or invalid signature (404), and keys outside `social/`, `renders/`
  and the other prefixes post media can come from.
- It serves through the existing `storageResponse` (range requests for video).
- Links are built from `PUBLIC_APP_URL` (or `ORIGIN`).
- Even when storage is a bucket with a public URL base, the link goes through this route, which
  reads from the bucket via the storage provider. A bucket URL would never expire (Claude's call).

**Images.** Meta takes JPEG only. A PNG or WebP render is converted to a JPEG copy next to it
(`social/<ws>/meta_<target>_<n>.jpg`, quality 92, sRGB) before the link is made. The copy is
removed with the post's other temporary files.

**Cloudflare.**
- Checked 21 Dec: a request with Meta's crawler user agent (`facebookexternalhit/1.1`) gets the
  file through Cloudflare (200, no challenge).
- The first real post is the final proof.
- If Meta's fetch is ever blocked (error 9004 / 2207052), the fix is a Cloudflare rule that
  skips bot checks for `/api/social/media/*`. Only Bagas can add it, so he is asked then, and
  only if needed.
- Video may use the resumable upload (`rupload.facebook.com`, bytes sent directly) instead of
  a link, as the builder prefers.

**3:4 photos: padded to 4:5** (Bagas's choice, 21 Dec).
- During the JPEG conversion, a feed or carousel image taller than 4:5 is widened to exactly 4:5:
  1080×1440 becomes 1152×1440.
- The strip on each side (36 px for 3:4) is filled with the image's own edge colour, taken from
  the median of the outermost columns on that side.
- Nothing is cropped or scaled down.
- On the profile grid (3:4) the strips fall outside the visible area.
- Story cards are 9:16 and are not padded.
- Wider-than-1.91:1 images are not expected from the designs. If one comes, the form refuses it
  as today.
- The form's photo-shape check for token accounts allows 3:4, because the worker pads it.

### 4. "Same on Story" after the post (token accounts)

`queueStoryShare()` already runs after an Instagram feed post is published with
`options.shareToStory`. For token accounts it queues a `story` target with media chosen this way:

| Feed post | Story gets |
|---|---|
| Reels / video ≤ 60 s | The same video file. |
| Reels / video > 60 s | The existing "Post baru" card (`renderShareStory`) made from a frame at 1 s, without the sticker box. |
| Photo | The "Post baru" card made from the photo (9:16 framing), without the sticker. |
| Carousel | The "Post baru" card made from the first item. |

**Business accounts** (Claude's call).
- The Facebook Login account node has no reliable account-type field, so Ngomten does not guess.
  Story stays allowed.
- When Meta refuses a Story because the account is not Business:
  - the Story target fails with "Story lewat API hanya untuk akun Instagram Business. Ubah
    jenis akun di aplikasi Instagram (Pengaturan → Jenis akun)";
  - the feed post stays published;
  - `metadata.storyUnsupported = true` is saved on the account.
- With that flag set, the form hides the Story type and the "Bagikan juga ke Story" checkbox,
  with that reason. Reconnecting clears the flag.

### 5. Post form (`PostComposer.svelte`)

When the chosen workspace's Instagram account has `metadata.connection === "meta_token"`:

- **Hidden:** Musik, and "Bagikan juga ke Facebook" with its Page picker. A short note lists
  what the token can't do.
- **Collaborators** no longer need the instagrapi lookup. Usernames are checked only for format
  in `social-posts.ts`; Meta reports unknown ones when the container is created. The
  "Eksperimental" badge on Reels collab goes away.
- **"Bagikan juga ke Story setelah tayang"** gets the token wording: "Story berisi video/gambar
  yang sama dibuat otomatis setelah post tayang." The old wording mentions the sticker.
- **Carousel** is allowed again (the pause message is shown only for session accounts).
- **Story** type and the Story checkbox: hidden only when `metadata.storyUnsupported` is set (§4).

`/api/outputs/[id]/publish` and `listSocialAccounts()` expose the safe fields `connection`,
`storyUnsupported` and `credentialExpiresAt`, and never the secret.

### 6. Settings and switches

- Env `SOCIAL_META_TOKEN=1` turns the tab on (on in prod once deployed). With it off nothing changes.
- `META_GRAPH_API_VERSION` (already read in settings) is used for every call. Default: the
  newest version the docs list when building.
- Leftovers from the September prototype get cleaned up:
  - `UPDATES.md` §18 gets a line saying it was replaced by this design.
  - The `graph.instagram.com` test in `tests/core.test.ts` is removed or rewritten against the
    new module.

### 7. Tests

- Unit tests for `meta.ts` with a fake `fetch`:
  - every kind's call sequence;
  - polling until FINISHED, and ERROR;
  - each error class → outcome;
  - "uncertain" after `media_publish`;
  - the token never appears in returned metadata.
- Worker tests: token accounts branch to Meta; the carousel pause applies only to session
  accounts; the quota defer; Story-after-post media choice.
- Route tests for signed links: valid, expired, tampered, outside allowed prefixes, range request.
- Connect API tests with a fake Graph: one account, several accounts, no linked account, missing
  scopes, switching from a session account.
- Browser check of `/publishing` and the composer at 375/768/1440, light and dark.

### 8. Rollout

1. Build in the `meta-token-publishing` worktree. Deploy with the usual routine.
2. Bagas saves the token on the server (`~/.meta-token`, chmod 600). Claude checks it with
   `debug_token` and `/me/accounts`, without printing it.
3. Bagas connects @mokultur with the token in Akun publikasi.
4. First real tests, one at a time, with Bagas watching the profile:
   1. a photo with one collaborator and Story after it;
   2. a Reels ≤ 60 s with Story after it;
   3. a carousel.
5. Then @ngobrolinkultur in its workspace, if the token reaches its Page.

## Left to the builder

- Module and file names, and whether Graph calls share a small client helper.
- Exact poll intervals within the bounds above.
- Exact Indonesian copy, following DESIGN.md's copy rules.
- How the signed link encodes its payload (any HMAC scheme with expiry and key binding is fine).
- Whether video uses links or the resumable upload, if the Cloudflare check passes.
- Whether the quota read is cached for a few minutes per account.
