# Publishing wizards for lay users — design

Date: 21 Dec 2026 · Status: draft for Bagas's approval (builder check done) · Builds on
[Meta token publishing](2026-12-21-meta-token-publishing-design.md) (live since 21 Dec, main b706318).

## 1. Intent and why

Publishing in Ngomten works, but only for someone who already knows how it works. To connect
Instagram through the Meta token you have to know Graph API Explorer, permissions and how to
extend a token; the help is a five-line list. Buat post is one long screen with every option at
once. The Story that follows a post is made automatically, right after the post goes live, with no
preview and nothing to change.

Bagas wants publishing that a lay person (a workspace admin or creator who is not technical) can
get through on their own: connect accounts once, then post with the Story they want. Success: a
new workspace admin connects Instagram with a long-lived token and sends a first post with a
Story they edited, without asking anyone and without reading anything outside Ngomten.

## 2. Goals, non-goals, anti-goals

**Goals**
- A **connect wizard** (Siapkan publikasi) that walks through connecting Instagram with the Meta
  token, checking every step live, and TikTok with the existing login window.
- A **post wizard** that replaces Buat post and the editor's Publikasikan dialog: six steps,
  every option of today's composer still reachable.
- **Story editing**: what goes to Story, its label, the line under the card, the background and
  the logo; set in the post wizard with a live preview, changeable from Publikasi while the post
  is still scheduled; savable as the workspace's default.

**Non-goals** (decided)
- Android. Web only until Bagas says otherwise; apps/android is not touched.
- Facebook Login ("Hubungkan dengan Facebook" button). Bagas chose the guided token paste.
- A Story that reshares the post through the token: Meta's API has no post sticker. Resharing
  stays a session-account feature ("Post asli (bisa diketuk)").
- Holding the Story after the post goes live for a manual send ("Story waits for me"). Possible
  later as a per-post choice.
- Changing a Story after it is posted, or after its post went live.
- A saved draft of an unfinished post wizard (leaving warns instead).
- Same-video Story for session accounts; choosing a different video frame for the card.

**Anti-goals** (would make this a failure even if it works)
- A lay user meets jargon with no explanation (token, scope, Page ID, container).
- Anything posts without the person pressing Kirim or Jadwalkan.
- The token is shown back, logged or returned by any API (unchanged rule).
- A power feature of today's composer disappears (music, Facebook share, collaborators, TikTok
  caption card, privacy, comments, schedule, uploads, carousel order checks).

## 3. Constraints

- UI follows apps/web/DESIGN.md; new patterns go into it in the same commit with `updated:`
  bumped. Every new screen is checked at 375 / 768 / 1440, light and dark. `bun run check` stays
  0 errors, 0 warnings.
- Copy is Indonesian, plain, second person ("Anda"), like the rest of the app.
- Permissions stay as today: connecting accounts = workspace admins (`requireWorkspaceAdmin`);
  creating posts = whoever can today.
- The Meta token path needs `SOCIAL_META_TOKEN=1` (on in production). Without it the connect
  wizard's Instagram steps point to the existing connect dialog instead.
- Token rules from the token spec stay: used only on the server, Page token stored encrypted,
  never echoed, never logged.
- Tests that write to the database in `.env` are never run (worker.test.ts, canva_workflow.test.ts,
  render.test.ts); *_browser tests are not part of the routine suite.

## 4. Approaches considered

| Decision | Options | Chosen | Why |
|---|---|---|---|
| What the wizard covers | A connect only · B post only · C both, connect first | **C** (Bagas) | Nobody posts until connecting works; Story editing needs the post wizard. |
| How Instagram connects | A Facebook Login button (needs App ID/secret on the server, testers until Meta App Review) · B guided token paste | **B** (Bagas) | Works today with no server setup and no App Review. |
| When the Story can be edited | A in the wizard and while the post is scheduled · B the Story waits after the post for a manual send | **A** (Bagas) | Stays hands-off for lay users; B can come later per post. |
| Post wizard vs today's composer | Beside it ("Mode sederhana") · replace it | **Replace** (my call, shown in the approved mockup) | One way to post; power options move into "Pilihan lain" inside the steps. |
| Story preview | Server renders a PNG per change · the browser renders the same template HTML | **Browser, same template** (my call) | Instant while typing, and what you see is what the worker renders. |
| Does "Bagikan ke Story" start on? | always off (today) · always on · the workspace default | **Workspace default** (Bagas) | An admin sets it once ("langsung story" for Mokultur) without surprising other workspaces; off until saved. |
| Where Story defaults live | Inside `workspaces.brand` · a new `workspaces.publishing` JSON column | **New column** (my call) | `brand` is normalised field by field for templates; publishing settings don't belong there. |

## 5. Part 1 — Connect wizard (Siapkan publikasi)

Mockup: `.superpowers/mockups/connect-wizard.html` (approved 21 Dec).

### Where and who
- New page **`/publishing/mulai`**, title "Siapkan *publikasi.*" in the dashboard's voice, step bar
  like Siapkan workspace (one thin bar per step, label under it, every step a button; on phones
  only the current step is named: "Cek · langkah 4 dari 7").
- Workspace admins. Others who open it see one line: "Minta admin workspace menghubungkan akun."
- Opened from: the dashboard's "Hubungkan akun publikasi" step (href changes from `/publishing`),
  a "Panduan" button in Akun publikasi's header, and Akun publikasi when no account is connected.
  The existing connect dialog stays for quick reconnects ("Hubungkan ulang").

### Steps
1. **Akun** — two cards, Instagram and TikTok, each showing its current state (belum terhubung /
   terhubung lewat token Meta / terhubung lewat sesi). The person ticks what to set up. Steps for
   an unticked platform are skipped.
2. **Persiapan** (Instagram) — three items the person confirms, each with a short how-to that
   opens in place:
   - the Instagram account is professional, Business if they want Story (how to switch in the
     Instagram app);
   - it is linked to a Facebook Page (Instagram → Pengaturan → Pusat Akun);
   - they have a Meta app ("Cara membuat aplikasi", a few steps on developers.facebook.com).
   Nothing here can be checked by Ngomten yet; the checks come at step 4.
3. **Token** — "Buat token di Meta", five numbered steps with a picture each (a large picture
   beside the list on wide screens shows the step being read):
   1. Buka Graph API Explorer (link button, opens a new tab:
      `https://developers.facebook.com/tools/explorer/`).
   2. Pilih aplikasi Meta Anda (top-right "Meta App" field).
   3. Tambahkan izin: `instagram_basic`, `instagram_content_publish`, `pages_show_list`,
      `pages_read_engagement`, `business_management`, as chips, with **Salin semua nama izin**
      (copies them comma-separated).
   4. Klik "Generate Access Token", pick the Page linked to Instagram, allow.
   5. Salin tokennya (starts with `EAA`).
4. **Cek** — a monospace textarea ("Tempel tokennya di sini"); checked automatically on paste and
   with a **Periksa** button. The answer is a checklist, one line per check, each a plain sentence:
   - Token terbaca / "Token ini tidak bisa dibaca. Salin ulang dari Graph API Explorer."
   - Halaman Facebook ditemukan: **<names>** / "Token ini tidak membuka Halaman mana pun…"
   - Akun Instagram: **@username** (radio cards when there are several) / "Halaman <name> belum
     terhubung ke akun Instagram." with the how-to and **Ulangi langkah Token**.
   - Izin publikasi lengkap / "Izin yang belum dicentang: …" with **Ulangi langkah Token**.
   - Masa berlaku: long-lived → "Token Halaman tidak kedaluwarsa" (what is stored is the Page
     token, which does not expire when made from a long-lived token; the user token's 60-day date
     is not shown); short-lived (under a day) →
     amber "Token ini berakhir dalam 1 jam. Di langkah berikutnya kita buat jadi jangka panjang."
   A check that cannot run yet because an earlier one failed shows greyed ("diperiksa setelah …").
   - Long-lived and complete → **Hubungkan** connects (same server call as today) and moves on.
   - Short-lived and complete → **Lanjut ke Perpanjang**; nothing is saved yet.
5. **Perpanjang** (only for a short-lived token) — Access Token Debugger
   (`https://developers.facebook.com/tools/debug/accesstoken/`): paste the token, Debug, "Extend
   Access Token", copy the new one, paste it here. Same checklist; when it is long-lived,
   **Hubungkan**.
6. **TikTok** — the existing login window (`LoginWindow.svelte`) with two or three lines of steps
   around it, and "Tempel session" as the fallback, as in today's dialog.
7. **Selesai** — "Publikasi *siap.*", a `dl` per connected account (how it is connected, token
   validity) with **Ubah** going back to its step, then **Ke Akun publikasi** and
   **Buat post pertama →** (`/posts/new`).

Every step can be skipped (**Lewati**); nothing is connected except by **Hubungkan**. Leaving
with a pasted token clears it. The pasted token never leaves the server's memory except as the
stored, encrypted Page token (unchanged).

### Server changes
- `lookupMetaToken` also returns `pagesWithoutInstagram: string[]` (Page names reached by the
  token that have no linked Instagram account) and `scopesKnown: boolean`, so the checklist can say
  which Page to fix and when the permissions could not be read. `inspectMetaToken` keeps those
  Pages instead of dropping them.
- The `metaToken` rate limit goes from 10 to 20 per 10 minutes (the wizard checks, re-checks after
  Perpanjang, then connects).
- Dashboard setup step href → `/publishing/mulai`.

### Pictures
The guide needs pictures of Meta's pages. Ngomten cannot sign in to Meta, so the first build uses
simple drawn illustrations (inline SVG in the app's style: the relevant part of the page with the
button or field highlighted). Real screenshots can replace them later if Bagas takes them. The
step texts must be checked against Meta's current pages by Bagas before release, since Meta
changes them often.

## 6. Part 2 — Post wizard (Buat post)

Mockup: `.superpowers/mockups/post-wizard.html` (approved 21 Dec).

### Where
- Replaces the body of `/posts/new` and the `PostComposer` inside the editor's Publikasikan
  dialog. One `PostWizard` component serves both; in the dialog the Konten step is already done
  with that output and the wizard opens at Tujuan. In the dialog the content cannot be changed
  (Konten shows it, without "Ganti"); posting something else is done from Buat post.
- Title "Buat post", step bar with six steps: **Konten · Tujuan · Caption · Story · Waktu ·
  Cek & kirim**. Phones name only the current step. Leaving with choices warns first.

### Steps
1. **Konten** — "Apa yang mau diposting?" with **Dari konten** / **Unggah file**.
   - Dari konten: recent rendered outputs as picture cards (thumbnail, title, kind and length,
     "siap" or "render lama"), those without a published post first, the others with a
     "Sudah diposting" badge; a search box filters by title. Same source as today's picker
     (`listContents`), extended to know which contents have a published publication.
   - Unggah file: today's upload (chunked for big files), the list of files with remove buttons.
   - Problems that don't depend on the post kind (missing render files, a file type that can't be
     posted) are said here; problems that do (too long for Reels, a ratio the kind refuses) are said
     at Tujuan, once the kind is known.
2. **Tujuan** — the connected accounts as cards to tick (Instagram, TikTok), each with its own
   options:
   - Instagram: **Jenis post** (Foto / Carousel / Reels / Video feed / Story; chosen from the media,
     changeable), **Kolaborator** (up to 3), and under **Pilihan lain**: music and "Bagikan ke
     Facebook" (session accounts only, as today).
   - TikTok: under **Pilihan lain**: privacy, comments, duet/stitch as today.
   An account that needs a new login shows that with a link to the connect wizard.
3. **Caption** — the caption, prefilled from the content's newest caption; counts and the
   Instagram limits line as today; "Caption TikTok sendiri" as today.
4. **Story** — see Part 3. Skipped (with one line saying why) when Instagram is not ticked or the
   Instagram kind is Story itself.
5. **Waktu** — **Sekarang** / **Jadwalkan** with date and time, as today (WIB, up to 90 days).
6. **Cek & kirim** — a `dl`: Konten (thumbnail, title, kind), Tujuan, Caption (first line, length,
   hashtag count), Story (one line, e.g. "Kartu "POST BARU", latar buram, setelah post tayang"),
   Waktu; **Ubah** per row jumps to its step. Any problem still open is listed above the button
   with a link to its step; the button (**Kirim** or **Jadwalkan**) stays off until there are none.

### Behaviour kept from today's composer
Every validation (`validateSocialMedia`, `igProblems`, caption limits, the TikTok rules), the
request to `POST /api/social/posts`, the redirect to `/posts?created=…`, the shareFirst choice in
the editor, and every option listed in the anti-goals. The wizard re-arranges; it does not change
what is sent, except the new `options.story` (Part 3).

## 7. Part 3 — Story editing

### What can be chosen
Per Instagram post, stored on the Instagram feed target as `options.story` (with the existing
`options.shareToStory` as the on/off switch):

```ts
interface StorySettings {
  content: "card" | "video" | "sticker";   // what goes to Story
  label: string;                            // the pill above the card, 1–24 characters
  hint: string | null;                      // the line under the card, up to 90; null = automatic
  background: { kind: "blur" } | { kind: "brand" } | { kind: "color"; color: string }; // #RRGGBB
  showLogo: boolean;
}
```

- **content** by connection:
  - token account: **Kartu "post baru"** (`card`) or **Video yang sama** (`video`, only for a
    Reels/video of 3–60 s and at most 100 MB; otherwise the choice is off with one line, e.g.
    "Video ini 108 detik; Story maksimal 60 detik, jadi pakai kartu.");
  - session account: **Post asli (bisa diketuk)** (`sticker`: the card with Instagram's post
    sticker over it, today's behaviour) or **Kartu "post baru"** (`card`, no sticker).
  - Default: token → `video` when eligible, else `card`; session → `sticker`.
- **hint** `null` means automatic: "Ketuk untuk lihat post" for `sticker`, "Lihat post lengkapnya di
  profil @username" otherwise (`shareStoryHint`, live since b706318).
- **background**: `blur` (today's blurred, darkened post picture; logo as today), `brand` (the
  darkest of the brand's ink, accent and highlight colours, else near-black `#0B0B0F` when none of
  them is dark: dark palettes such as "Malam" have a light ink), `color` (a colour picker).
- **Contrast** (`brand` and `color`): the line under the card is white on a dark background and
  near-black on a light one (relative luminance above 0.5 = light), and the logo is the
  dark-background version on a dark background when there is one, the normal logo on a light one.
  Same rule in the preview and the worker.
- Label, hint, background and logo do not apply to `video`; the editor hides them and the preview
  shows the video's first frame with "Video ini tayang di Story apa adanya."

### The editor
- `StoryEditor` (used in the wizard's Story step and in the Ubah Story dialog): switch
  "Bagikan juga ke Story setelah post tayang", the content choice, Label di atas, Kalimat di bawah
  (placeholder shows the automatic line), Latar (three swatches), Tampilkan logo, and in the
  wizard **Jadikan bawaan untuk post berikutnya**.
- `StoryPreview`: the card drawn by the same `renderShareStoryHtml` the worker uses, in a sandboxed
  iframe scaled to the column (300 px wide on desktop, on top of the fields on phones), updated as
  the person types. The picture is the post's image, or for a video a frame taken in the browser
  (a `<video>` seeked to 1 s and drawn to a canvas; when that fails, the content's thumbnail).
- Defaults come from the workspace (`workspaces.publishing.storyDefaults`), else the built-in ones.
  **Jadikan bawaan** saves whether Story is on, the label, hint, background and logo (not content)
  when the post is sent. The switch "Bagikan juga ke Story" starts as the workspace default says,
  and off when no default was saved. It is for workspace admins only (like every workspace-wide setting); creators don't see it. It
  is its own admin-checked call (`PUT /api/workspace/publishing`), made after the post is created.
- The preview's iframe is sandboxed and has no session cookie, so the page fetches the post's
  picture (and the brand logo) itself and passes them in as data URLs.

### Template and worker
- `ShareStoryInput` gains `background` and `showLogo` (label and hint exist). `renderShareStory`
  passes them through; the worker reads `options.story` in `queueStoryShare`:
  `video` → today's same-video path if still eligible, else the card; `sticker` → today's sticker
  path (session only; on a token account it falls back to `card`); `card` → the card without
  sticker. Missing `options.story` (posts made before this) → today's behaviour.
- Validation lives in `@ngomten/shared` (`readStorySettings`), used by the web API and the worker:
  unknown fields dropped, lengths clamped, colour checked, content checked against the connection.

### Editing while the post is scheduled
- Publikasi (`/posts`): under an Instagram target with `shareToStory`, a line
  "Story setelah tayang · <summary>" and **Ubah Story**, shown while the target is `queued` and the
  post's `scheduledAt` is more than a minute away.
- The line shows under **every** queued Instagram feed target of a scheduled post (not for an
  Instagram post whose kind is Story): "Story setelah tayang · <summary>" with **Ubah Story**, or
  "Tanpa Story" with **Atur Story** when it is off. It is a line under the Instagram row, not a row
  of its own: the Story target only exists once the post goes live.
- **Ubah Story** opens a dialog with `StoryEditor` + `StoryPreview` (no "Jadikan bawaan");
  **Simpan** sends `PATCH /api/social/posts/[id]/targets/[targetId]/story` with
  `{ shareToStory, story }`. The server checks workspace, platform, status and time again and
  answers 409 "Post ini sudah diproses; Story tidak bisa diubah lagi." when too late. Turning Story
  on is refused with the same rules and copy as `createPost` (an Instagram kind of Story; a token
  account marked `storyUnsupported`).
- A post sent now: its Story follows right away and cannot be changed (the line shows without the
  button).

### Data
- Migration **0052**: `workspaces.publishing` JSON, nullable: `{ storyDefaults?: Omit<StorySettings,
  "content"> & { enabled: boolean } }`. Read with `jsonObject` like every JSON column.
- `publications.options.story` needs no migration (options is JSON).

## 8. Testing

- Unit: `readStorySettings` (limits, colour, content per connection); `renderShareStoryHtml` with
  each background and without logo; the worker's choice from `options.story` (pure function beside
  `storyShareSource`); `lookupMetaToken` with pages without Instagram and unknown scopes; the
  PATCH rules (wrong workspace, published target, post due within a minute, session/token content);
  defaults saved only with "Jadikan bawaan", by admins only; the Story switch starting from the
  workspace default (off without one).
- Browser (manual, production data, read-only): both wizards at 375 / 768 / 1440, light and dark,
  no overflow or console errors; the preview matches a worker-rendered card for the same settings.
- Real check with Bagas after deploy: one scheduled post whose Story is changed from Publikasi
  before it goes live.

## 9. Left to the builder

Component boundaries inside `PostWizard`, the exact wording beyond the lines quoted here, the
illustrations, how the Konten list knows "Sudah diposting" (a join on published publications is
enough), and the order of building inside each part. Part 1 ships first and can be deployed on its
own; Part 2 and Part 3 ship together.

## 10. Calls I made (for Bagas to check)

1. The post wizard replaces today's Buat post and the editor dialog's composer (no "simple mode"
   beside it).
2. The account type (Business or Creator) is not shown in the connect wizard: Meta's API does not
   say it. Story support is learned at the first Story, as today.
3. The old connect dialog stays for "Hubungkan ulang"; the wizard is the way in for new setups.
4. Guide pictures start as drawn illustrations; real screenshots later if you take them.
5. Story defaults go in a new `workspaces.publishing` column (migration 0052).
6. The token check limit goes from 10 to 20 per 10 minutes.
7. Default Story content stays as you chose on 21 Dec: same video when it fits, else the card
   (token); the reshare sticker for session accounts.
8. "Warna brand" is the darkest of the brand's colours (near-black when none is dark), and the line
   under the card and the logo switch by contrast, so a light background stays readable.
9. In Publikasi, Story can be switched off, back on, or added to a scheduled post made without one;
   the Ubah Story line sits under the Instagram row.
10. "Jadikan bawaan" is for workspace admins only; creators don't see it.
