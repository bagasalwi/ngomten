# Social publishing (Instagram, Facebook Page, TikTok)

Ngomten publishes to **one Instagram account, its Facebook Page and one TikTok account per
workspace** (the Page needs a Meta token, see "Facebook Page"). Workspace admins
connect the accounts in **Akun publikasi** (`/publishing`); members publish renders or uploaded
files in **Publikasi → Buat post** (`/posts/new`), now or on a schedule.

## Architecture

```
browser ─▶ web (SvelteKit) ─┬─▶ social-service (FastAPI, 127.0.0.1:3021, X-Internal-Token)
                            │       ├─ instagrapi 3.1.0 (Instagram private mobile API)
                            ▼       └─ autotok 2.1.0   (TikTok web API; login via Steel)
                          jobs ─▶ worker (lane "social") ─┘
```

- **social-service** (`apps/social-service`, Python) is stateless for credentials. The web app and
  the worker send it the decrypted session for each call and store the session it returns,
  encrypted. The only state it keeps is a login in progress, held in memory for up to 15 minutes.
- **Secrets** (Instagram session + password + proxy, TikTok cookies + proxy) live in
  `social_accounts.secret_data`, encrypted with AES-256-GCM (`packages/publishing/src/secrets.ts`)
  using the key `SOCIAL_SECRETS_KEY`. They are never logged and never sent to the browser.
- **Publishing** runs in the worker's `social` lane (`apps/worker/src/social.ts`).
  - Each target (one platform of one post) is a `publications` row with its own status:
    `queued → processing → published | failed | needs_action | cancelled`.
  - **Retries:**
    - TikTok: only errors autotok marks `retryable`, at most 3 attempts.
    - Instagram and Facebook: never once the post may be out. An interrupted upload becomes `needs_action`
      ("cek profil"); retrying it requires the person to confirm the post is not online.
  - **Throttle per account:** `SOCIAL_MIN_GAP_SECONDS` (default 120) between publishes and at most
    `SOCIAL_MAX_PER_HOUR` (default 6) per hour. Throttled jobs are deferred, not failed.
  - **Schedules:** `scheduled_at` is stored in UTC and runs as a job at that time on both
    platforms. TikTok's own scheduler is not used, because it cannot be cancelled from
    Ngomten and it refuses private posts.
  - **Worker restart:** jobs left `running` by a previous worker are requeued. Publishes are the
    exception: they become `needs_action`, because they may already be online.
- **Media limits** are in `packages/shared/src/social-limits.ts`, with the official source of every
  number. They are checked in the browser and again on the server before anything is queued.
- **Uploaded files** are stored under `social/<workspace>/`. They can be read only by members of
  that workspace, and are deleted once every target is published or cancelled.

## Setup

1. Migration: `mysql ngomten < packages/database/drizzle/0024_social_publishing.sql`, after a
   backup.
2. Python 3.10+ with venv (`apt install python3.12-venv`), then:
   ```
   python3 -m venv ~/.local/share/ngomten/social-venv
   ~/.local/share/ngomten/social-venv/bin/pip install -r apps/social-service/requirements.txt
   ```
3. `.env`: `SOCIAL_SECRETS_KEY=$(openssl rand -base64 32)`,
   `SOCIAL_SERVICE_TOKEN=$(openssl rand -hex 32)` and `SOCIAL_SERVICE_URL=http://127.0.0.1:3021`.
   See `.env.example` for the throttle and upload options.
4. Service:
   ```
   cp deploy/ngomten-social.service ~/.config/systemd/user/
   systemctl --user daemon-reload
   systemctl --user enable --now ngomten-social
   ```
   Then restart web and worker.
5. ffmpeg must be on PATH, because the service makes video thumbnails with it.

## Instagram login

Three ways, in the order the dialog offers them:

- **Login di jendela (default):** `POST /ig/window`. The service opens instagram.com in Steel
  (the same window and `/social-view/` gateway as TikTok, one window at a time) and the person
  logs in there, including any verification Instagram asks for (app approval, WhatsApp, SMS,
  authenticator). The service waits for the web `sessionid` cookie, then instagrapi uses it on
  the private API (`login_by_sessionid`, tried as given and URL-decoded) and checks it with
  `account_info`. No password is stored, so an expired session means **Perlu login ulang**.
  The home page is opened, not `/accounts/login/`, which answers 429 to the server's IP.
  Enabled by `SOCIAL_INSTAGRAM_WINDOW=1` (defaults to `SOCIAL_TIKTOK_WINDOW`).
- **Tempel session:** `POST /ig/import` with the `sessionid` cookie copied from a browser.
- **Password (below):** for accounts without two-factor; the password is kept for relogin.

Steel starts every login from an empty browser profile and deletes it when it stops
(`ExecStartPre`/`ExecStopPost`), so no tab or cookie from one login reaches the next.

Password login:

1. The admin enters username, password and optional proxy. The proxy is used for the login and
   for every upload, so Instagram keeps seeing the same IP.
2. If Instagram asks for a code, the dialog asks for it:
   - **Two-factor (SMS / authenticator app):** instagrapi keeps no resumable state, so the code
     step logs in again with the code on the same device settings.
   - **Security check (code by email/SMS):** the login thread waits in instagrapi's
     `challenge_code_handler`, and the code request hands the code to it. The challenge only lives
     in that Client.
3. The session (`get_settings()`) and the password are saved encrypted. Publishing reuses the
   session. When Instagram refuses it (`LoginRequired`), the service logs in again once with the
   saved password; if that needs a code, the account becomes **Perlu login ulang**.
4. Error → account status:
   - challenge, two-factor, bad password → `needs_login`
   - Instagram logged the session out (`user_has_logged_out`, `logout_reason`): instagrapi reports
     it as a refused upload (`PhotoNotUpload` around a 403), so the service reads the error text.
     One relogin with the saved password, else `needs_login`, and the post is held for "Coba lagi
     semua" instead of failing as "media ditolak" (no 4:5 retry either)
   - `feedback_required`, "please wait a few minutes", rate limits, IP blocks → `restricted`, and
     the account rests an hour before the next try

## Instagram extras

- **Collaborators:** up to 3. The usernames are resolved to ids when the post is created, so a
  wrong name is refused right away.
  - Photo, carousel and video use instagrapi's `coauthor_user_ids`.
  - `clip_upload` (reels) has no such parameter in instagrapi 3.1.0. Ngomten sends the same
    field through `extra_data={"invite_coauthor_user_ids": [...]}`, and the UI marks it
    **Eksperimental**.
  - Stories do not support collaborators.
- **Share to Facebook:** `share_to_facebook=True`. instagrapi discovers the linked Facebook
  destination by itself. If that fails, enter `fb_destination_id` (a number) and the type
  (Page / personal account) in the composer. Not available for Stories, because instagrapi's
  story uploads have no Facebook parameters. Destinations can be saved on the Instagram account
  (`social_accounts.metadata.facebookPages`, `PUT /api/social/accounts/[id]/facebook-pages`, any
  member); the last one used (`facebookLast`) is preselected.
- **Carousels are paused (24 Oct 2026):** every Instagram carousel sent through instagrapi
  (`media/configure_sidecar/`) came back `login_required` within ~20 s and Instagram ended the
  account's session each time (4 of 4, with and without music; photos, Reels and Stories 9 of 9
  fine). `INSTAGRAM_CAROUSELS_PAUSED` (shared/social-limits.ts) refuses them in the composer and the
  server, and the worker fails any queued one without sending it. Do not re-enable without a test
  account.
- **Music (feed photo, carousel):** the composer searches Instagram's library through
  `POST /ig/music/search` (instagrapi `search_music`, raw `music/search_v2/` as a fallback) with the
  account's session. The chosen track goes in the target's `options.music` (asset and cluster ids,
  title, artist, length, start) and the upload uses `photo_upload_with_music` /
  `album_upload_with_music` with 30 seconds from the chosen start (shorter when the song ends).
  Reels and videos keep their own sound; TikTok posts here are video only.
- **Story:** photo or video, with no caption (the story upload ignores it).
- **Schedules:** "Ubah jadwal" on Publikasi moves every target still waiting. Each target keeps
  its own `scheduled_at`; a job queued for the old time sees the new time and skips, so nothing is
  posted twice.

## Token Meta (API resmi)

An Instagram account can also be connected with a Meta token instead of a session (Akun publikasi
→ Instagram → **Token Meta**, shown when `SOCIAL_META_TOKEN=1`). Posts then go through Meta's
Content Publishing API (Facebook Login variant, `graph.facebook.com`, version from
`META_GRAPH_API_VERSION`, default `v25.0`) instead of the social service.

- **Token:** a Facebook Login *user* token (Graph API Explorer or your app) that reaches a Facebook
  Page linked to the Instagram professional account. Scopes: `instagram_basic`,
  `instagram_content_publish`, `pages_show_list`, `pages_read_engagement`. The server lists the
  Pages it reaches, the admin picks the Instagram account, and only that Page's own token is stored
  (encrypted, like every secret). A long-lived user token gives a Page token that does not expire;
  a short one ends within hours. The card shows the expiry and warns 7 days before.
- **Never shown again:** neither token is logged, returned by an API or shown; Graph errors are
  stored with the token masked (`response_metadata.graph`).
- **What works:** photos, Reels/videos, carousels (2–20, not paused for token accounts),
  collaborators (up to 3, usernames checked by Meta when the post is created) and Story. "Bagikan
  juga ke Story" sends the same video when the Reels is 60 s or shorter, else a "Post baru" card
  without a sticker (the API has none).
- **What does not:** Instagram music and Instagram's own "Bagikan juga ke Facebook" (the form hides
  them; posts queued before a switch go out without them, with a note). For Facebook, the Page is a
  target of its own (next section).
- **Business accounts:** Meta refuses Stories from Creator accounts. The first refusal marks the
  account (`metadata.storyUnsupported`) and the form stops offering Story; reconnecting clears it.
- **Media links:** Meta downloads every file from `/api/social/media/<token>/<name>`, a link signed
  with the secrets key that works for 2 hours. Pictures are converted to JPEG and 3:4 ones widened
  to 4:5 with each side's edge colour (the API refuses taller); the copies are removed afterwards.
  `PUBLIC_APP_URL` (or `ORIGIN`) must be the app's `https://` address.
- **Limits:** Meta allows a number of API posts per rolling 24 hours (usually 100, shown on the
  card). When it is used up, targets wait until the oldest post leaves the window.
- **Errors:** an expired or revoked token (190) holds the posts and marks the account "perlu
  login"; rate limits retry; anything after the publish call was sent waits for a person
  ("mungkin sudah tayang"). Held posts are not retried on connect: use "Coba lagi semua".
- **Switching:** connecting with a token or a session replaces the other on the same account row
  (`metadata.connection` is `meta_token` or `session`).

## Facebook Page

With a Meta token, the Page linked to the Instagram account is a target of its own: the same media,
caption and time as Instagram, its own status, Coba lagi, throttle and Story
(`packages/publishing/src/facebook.ts`; design in
`docs/superpowers/specs/2026-12-22-facebook-page-publishing-design.md`).

- **Account:** `social_accounts.platform = "facebook"`, with the same encrypted Page token as
  Instagram's. It is saved together with Instagram when the token also has `pages_manage_posts` for
  that Page; without it only Instagram connects. For an account connected earlier, **Aktifkan** on the
  Facebook card (`POST /api/social/facebook/connect`) uses the stored token. A Page that was
  disconnected stays off until Aktifkan. Connecting another Instagram account lets
  the old Page go: a token that can post to its own Page replaces it (waiting posts go to the new
  Page, as the confirm says), while a token without that permission, or a login by session,
  disconnects it and cancels what still waited for it (`facebook-page.ts`).
- **What goes where:**

  | Post | Calls |
  |---|---|
  | Video of 3–90 s, 9:16 to 16:9, short side ≥ 540 px | `/{page}/video_reels`: start, the file itself to `rupload.facebook.com`, finish |
  | Any other video | `/{page}/videos` on `graph-video.facebook.com`: start, the file in the pieces Facebook asks for, finish |
  | Photo | `/{page}/photos`, the picture in the request (`source`) |
  | Carousel (2–20 photos) | unpublished `/{page}/photos`, then `/{page}/feed` with `attached_media` |
  | Story | `/{page}/photo_stories` or `/{page}/video_stories` (3–60 s) |

  A carousel with a video is refused in the form. Pictures keep their shape (no 4:5 padding).
- **The files are sent, never fetched:** Facebook can also download from an address (`file_url`, `url`),
  but refuses sites whose `robots.txt` restricts it, and Cloudflare's managed `robots.txt` does. On 23
  Dec 2026 a Reels failed that way ("403 Restricted by robots.txt"). Instagram still downloads its media
  from the signed links: its API takes pictures only that way.
- **Never twice:** no answer, or Meta's "unknown error", after the publishing call makes the target
  "Perlu dicek", as does a video still processing after 15 minutes; Coba lagi then asks to look at the
  Page first. Anything before that call is tried again (up to 3 times) or fails with Meta's reason.
- **Kirim ke Facebook / Kirim ke Instagram** (Publikasi, `POST /api/social/posts/[id]/send` with
  `{ platform }`) adds the missing target to a post that is already out elsewhere, so it goes to that
  platform alone: once per platform and post, only while its files are still the ones that went out,
  without a Story (and on Instagram without collaborators or music). Not for uploads (removed once a
  post is out), and not to Facebook while Instagram's own Facebook share may still happen or already
  did (`resend-rules.ts` decides, for the buttons and the route). Nothing is ever sent there by itself.
- **Not covered:** Instagram collaborators and music, personal profiles, groups.

## TikTok login

TikTok's login needs a real browser window, and the server has no screen.

1. Ngomten starts a **self-hosted Steel browser** (`deploy/ngomten-steel.service`):
   - native Node, so no Docker and no iptables changes;
   - listens on `127.0.0.1:3022`, with CDP on `127.0.0.1:9222`;
   - started only for a login and stopped afterwards (`STEEL_ON_DEMAND=1`), because Steel plus
     Chromium take about 1 GB.
2. The person opens the window from their own browser through `/social-view/<token>/`. That
   gateway lives in social-service (`social_service/viewer.py`):
   - it forwards only Steel's viewer page and its `cast` websocket, never the CDP endpoint;
   - the token is an HMAC that is valid only while that login waits, for at most 15 minutes.
3. The person logs in (QR, email/username, phone). The cookies (`sessionid`, `tt-target-idc`, …)
   are returned to the web app and saved encrypted.
4. **Fallback (always available):** "Tempel session". Paste `sessionid` and `tt-target-idc` from
   a browser that is already logged in. The session is checked once (`check_session`).
5. **Cancelling:** closing the dialog (or the tab) cancels the login. As a safety net,
   social-service cancels any login that nobody has polled for 90 seconds
   (`logins.ABANDON_SECONDS`), so Steel never keeps running for an abandoned window.
6. **One window at a time:** Steel runs a single browser session, so a second TikTok login
   (any workspace) is refused with "sedang dipakai" until the first ends.
7. **Viewer quirks handled by the gateway:** Steel's player never reconnects a dropped cast
   connection (it happens after navigation or a new tab), which froze the frame and ignored
   clicks. `viewer._with_reconnect` patches the served player to reconnect. Steel's readiness
   check waits for its Chromium (`STEEL_SETTLE_SECONDS`, default 4) because a session requested
   while Steel is still launching fails at once. The unit sets `LOG_LEVEL=warn`, since Steel
   logs every page request (with TikTok tokens) at debug. `deploy/steel-patches.sh` fixes the
   mouse `buttons` state Steel sends (TikTok security dialogs ignored its clicks); re-run it
   after reinstalling Steel.

The reverse proxy must forward `/social-view/*` to `127.0.0.1:3021` (Caddy handles websockets).
Then set `SOCIAL_TIKTOK_WINDOW=1`; until then the dialog offers "Tempel session" only.

Only the login uses Steel. The upload signer is a local headless Chromium
(`AUTOTOK_BROWSER_PATH`). Do **not** set `AUTOTOK_BROWSER`, because autotok would send the signer
to Steel too, and Steel runs one session at a time.

Publishing uses autotok's HTTP upload: chunks go straight from the server to TikTok.
- Retryable errors (`UploadError`, `SigningError`, `RemoteBrowserError`) are retried up to
  3 times.
- `PublishUncertainError` becomes "Perlu dicek".
- `NotLoggedInError` marks the account "Perlu login ulang".
- The post URL is `https://www.tiktok.com/@<username>/video/<video_id>`, with the username
  entered at connection.

## Testing

- `apps/social-service`: `~/.local/share/ngomten/social-venv/bin/python -m pytest -q`. Fakes
  replace instagrapi, autotok and Steel; nothing reaches Instagram or TikTok.
- `bun test tests/social_publish.test.ts tests/admin_routes.test.ts` covers encryption,
  decisions, throttle, limits, the worker flow with a fake service, and permissions. Facebook:
  `tests/facebook_publish.test.ts`, `tests/facebook_target.test.ts` and
  `tests/facebook_target_browser.test.ts`, all against a fake Graph API.
- **A real account** (operators). Connect a **test account** in Akun publikasi; the login needs a
  person. Then, from `apps/web`:
  ```
  bun --env-file=../../.env scripts/social-try.ts --workspace <id> --platform instagram --check
  bun --env-file=../../.env scripts/social-try.ts --workspace <id> --platform tiktok --publish <storage key> --caption "Uji"
  ```
  `--check` only asks whether the session works. `--publish` posts one file already in storage,
  the way the worker does (TikTok defaults to private). Nothing secret is printed.
- **End to end:**
  1. Buat post with a photo to Instagram, "Sekarang". Publikasi shows *Dalam antrean* →
     *Sedang diunggah* → *Tayang*, and "Lihat" opens the post.
  2. Schedule a TikTok video 20 minutes ahead, then use "Ubah jadwal" or "Batalkan".

## Security checklist

- **Secrets at rest:**
  - `social_accounts.secret_data` is AES-256-GCM encrypted, with a fresh IV per value.
  - The key comes from env, not the repo.
  - Rotate with `scripts/social-rotate-key.ts` (see its header).
- **Never sent out:** sessions, passwords, cookies and proxy credentials never reach the browser
  (`SOCIAL_ACCOUNT_PUBLIC_FIELDS`, `proxyHint` shows the host only), logs (Python `log.redact`,
  access log off; the worker logs ids and outcomes only), or error messages (fixed Indonesian
  messages, never the platform's raw response).
- **Ownership:**
  - Every route checks the workspace (`requireWorkspace` / `requireWorkspaceAdmin` plus a
    `workspace_id` filter).
  - A login id only works for the person and workspace that started it.
  - The worker checks again that post, target and account share one workspace before decrypting.
- **Rate limits:** logins 5 per 10 min, codes 10 per 10 min, posts 20 per hour, uploads 60 per
  hour (`$lib/server/rate-limit.ts`).
- **Internal only:**
  - social-service listens on `127.0.0.1:3021` and every call needs `X-Internal-Token`.
  - Steel listens on `127.0.0.1:3022` and `127.0.0.1:9222`.
  - The only public path is `/social-view/<token>/` (TikTok login window, see above).
- **Uploads:**
  - The type is checked from the first bytes; size is capped by `SOCIAL_UPLOAD_MAX_MB`.
  - Files are stored under `social/<workspace>/`, readable by that workspace's members only (not
    public like renders).
  - They are removed after publishing, and unused ones after 7 days (worker, hourly).
- **Session files:** `.autotok/`, autotok-home and Python caches are gitignored. Ngomten
  writes no session to disk.

## Reverse proxy for the TikTok login window

`Caddyfile` route, inside the `mokusocial.mokultur.com` block, before the main
`reverse_proxy` (applied on prod 2026-10-20):

```
	handle /social-view/* {
		reverse_proxy 127.0.0.1:3021
	}
```

Then set `SOCIAL_TIKTOK_WINDOW=1` in `.env` and restart the web app.

## Risks

- **Terms of service.** Both libraries use unofficial APIs. Accounts can get security checks,
  temporary limits or bans. Start with a test account, keep the IP stable (proxy per account),
  and keep the throttle.
- **Stored Instagram password.** It is encrypted, but anyone with `SOCIAL_SECRETS_KEY` and the
  database can read it. Rotate the key with `SOCIAL_SECRETS_KEY_OLD`.
- **Licences.** instagrapi is MIT. autotok is AGPL-3.0 (or commercial). It runs **unmodified** in
  a separate process that Ngomten talks to over HTTP. Keep it unmodified. If it is ever
  modified, its source must be offered to users who interact with it over the network
  (AGPL §13). A commercial licence removes the question. This is not legal advice.
