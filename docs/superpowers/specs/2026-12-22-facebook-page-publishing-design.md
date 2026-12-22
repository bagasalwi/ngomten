# Instagram and Facebook from one post (design)

Date: 22 Dec 2026 · Status: approved by Bagas ("Bangun sekarang"), Story on Facebook included

## Why

Since @mokultur moved to a Meta token (21 Dec), automatic posts reach Instagram only: 6 feed posts
went out and none is on the Mokultur Page, which used to be filled by hand. The stored Page token
already has `pages_manage_posts` and does not expire. Bagas: "buat untuk bisa cover IG dan FB sekaligus".

## Goals

1. One post goes to Instagram and the linked Facebook Page: same media, caption and schedule.
2. Facebook is its own target with its own status. One failing never holds up or repeats the other.
3. Reels, video, photo, carousel (a multi-photo post) and Story, including the Story after a feed post.
4. A post already live elsewhere can be sent to Facebook later with one button. Nothing is sent by itself.
5. No new token for an account whose stored Page token may already post to the Page.

## Non-goals

- Facebook without a Meta token, personal profiles, groups, Facebook music.
- Instagram collaborators on Facebook (there a collaborator is another Page).
- A separate Facebook caption. Android.

## Approaches

- **Own target `facebook` with its own account row (chosen).** Status, retry, throttle, held posts and
  notifications already work per target and per account.
- "Bagikan juga ke Facebook" inside the Instagram target: less UI, but one status for two posts, and a
  retry could post twice. Meta's API has no such switch either.
- Cross-posting set in Meta Business Suite: nothing to build, but it does not cover API posts reliably
  and Ngomten could not show or retry it.

## Decisions

- **Account:** `social_accounts.platform = "facebook"`, `metadata.connection = "meta_token"`, the same
  secret shape as Instagram's. Name = Page name (shown without @).
- **Connecting:** connecting Instagram with a token also connects its Page when the token has
  `pages_manage_posts`; without it Instagram still connects. A Page the admin disconnected stays
  off. "Aktifkan" on Akun publikasi connects it from the stored Instagram token.
- **Default:** in Buat post the Facebook card is ticked when a Page is connected.
- **Reels:** `/{page}/video_reels` for 3–90 s, 9:16 to 16:9, short side ≥ 540 px. Anything else goes to
  `/{page}/videos`.
- **Photos:** `/{page}/photos`; several = unpublished photos + `/{page}/feed` `attached_media`. No 4:5
  padding. A carousel with a video is refused for Facebook with a plain sentence.
- **Never twice:** no answer (or Meta's "unknown error") after the publishing call is "Perlu dicek"; a
  clear refusal is "Gagal" or an account problem. Coba lagi on "Perlu dicek" asks to check the Page.
- **Sending later:** only posts whose files are still the ones that went out (same size); Story not included.

## Constraints

- Graph version from `META_GRAPH_API_VERSION`; behind `SOCIAL_META_TOKEN=1`; no migration.
- Copy in Indonesian, UI per `apps/web/DESIGN.md`. Tokens never logged, returned or stored in clear.
- No real Facebook post is made while building; Bagas's first post is the live test.
