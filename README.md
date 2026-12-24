<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/ngomten-logo-dark.svg">
    <img src="docs/brand/ngomten-logo.svg" alt="Ngomten" width="340">
  </picture>
</h1>

**Ngomten** — Indonesian slang for *ngonten*, "making content" — is a self-hosted studio for social
media teams. Paste a link, upload a clip or type a story, and it turns it into ready-to-post
**Reels, carousels and single images**, with an AI-written caption, brand templates, a timeline
editor, server-side rendering and publishing to Instagram, Facebook and TikTok.

Ngomten is built and used every day by a small Indonesian pop-culture newsroom (Mokultur). The
interface is in **Bahasa Indonesia**; the code, comments and most technical docs are in English.

<p align="center"><img src="site/ngomten/shots/editor-reels-light-1200.webp" alt="The Ngomten Reels editor: a 9:16 preview with a title card, a timeline and the text panel" width="900"></p>

> **Status:** works in production, but it is a young project with one main maintainer. Expect rough
> edges, Indonesian-only UI copy and docs that assume a single Linux server.

**Website:** <https://ngomten.bagas.directory/> · **Ringkasan (Bahasa Indonesia)** — lihat [di bawah](#bahasa-indonesia).

## Features

- **Sources** — import from X/Twitter, TikTok and Facebook links (via `yt-dlp`) and web articles,
  uploads, plain text, and RSS monitors that collect stories into an inbox.
- **AI captions** — any OpenAI-compatible API (with a fallback model), per-workspace caption
  profiles, style rules and examples, optional web search for facts.
- **Templates** — dozens of designs for single images, carousels and Reels; a template builder for
  your own layered designs; brand kits (logos, colours, fonts) per workspace.
- **Editors** — a photo/carousel editor and a Reels editor with a timeline (cards, logo, image
  inserts, subtitles, music with lyrics, trimming), click-to-edit on the canvas, undo/redo.
- **Rendering** — images and videos are rendered on the server with Playwright (Chromium) and
  ffmpeg; optional desktop **render nodes** (Windows/Linux tray app) can take over video encodes.
- **Subtitles** — transcription with local `whisper.cpp` or a hosted provider.
- **Publishing** — Instagram, Facebook Pages (with a Meta token) and TikTok, now or on a schedule, with per-account throttling and
  encrypted session storage ([docs](docs/social-publishing.md)).
- **Teams** — workspaces, roles (App Admin, workspace admin, creator), API tokens for automation
  ([agent API](docs/agent-api.md)), PWA with web push, link-in-bio page, in-app updates.

## Architecture

A Bun monorepo:

| Path | What it is |
| --- | --- |
| `apps/web` | SvelteKit app (UI + API), shadcn-svelte components — design rules in [`DESIGN.md`](DESIGN.md) |
| `apps/worker` | Job runner: sources, captions, transcription, renders, publishing |
| `apps/image-renderer`, `apps/video-renderer` | Playwright + ffmpeg renderers used by the worker |
| `apps/social-service` | Python (FastAPI) service for Instagram/TikTok, bound to localhost |
| `apps/render-node`, `apps/render-node-desktop` | Optional remote render node and its Tauri tray app |
| `packages/*` | Database schema and migrations (Drizzle, MySQL/MariaDB), template, caption, content, lyrics, storage and publishing engines |

The full design is in [`TECHNICAL_SPEC.md`](TECHNICAL_SPEC.md) (Indonesian/English mix).

## Requirements

- [Bun](https://bun.sh) 1.4 or newer
- MariaDB 10.11+ or MySQL 8
- ffmpeg 6.1+ and Chromium (`bunx playwright install chromium`, or an installed Chrome/Chromium)
- An AI for captions: any OpenAI-compatible API, Anthropic, or a local server such as Ollama
- Optional: `yt-dlp` (link imports), `whisper.cpp` (local subtitles), Python 3.12 (publishing service),
  S3/R2/MinIO (instead of local storage)

## Quick start (local)

```bash
git clone https://github.com/bagasalwi/ngomten.git
cd ngomten
bun install --frozen-lockfile
cp .env.example .env   # then set DATABASE_URL, SESSION_SECRET, PUBLIC_APP_URL and ORIGIN
```

Create an empty database (`utf8mb4`), then create the tables and the first admin:

```bash
bun run db:push
INITIAL_ADMIN_PASSWORD='choose-at-least-16-characters' bun run db:seed
```

Run the web app and the worker in two terminals:

```bash
bun run dev
```

```bash
bun run worker
```

Open <http://localhost:3000> and sign in as `admin`. The seed also adds a first workspace and the
full template catalogue. Then:

- **Status sistem** (`/status`, App Admin) lists what this install has and lacks (database and
  migrations, worker, storage, ffmpeg, Chromium, yt-dlp, transcription, AI, email, publishing…),
  each with how to fix it. `GET /healthz` is a public health check for monitors.
- **Pengaturan → AI untuk caption**: pick a provider and key (a local Ollama needs no key).
- **Brand → Panduan singkat**: name, *topic* (what the AI writes as an editor for), logos,
  colours, fonts, designs and caption voice.

## Self-hosting

Step by step with copy buttons: <https://ngomten.bagas.directory/panduan/>. The runbook (in
Indonesian) is [PRODUCTION.md](PRODUCTION.md): systemd user units and proxy examples in
[`deploy/`](deploy), [backups](docs/ops/backups.md) that also keep the keys, and
[local setup](docs/local-pull-and-run.md). In short:

| Task | Command |
| --- | --- |
| Update the database after a pull | `bun run db:status`, `bun run db:migrate` |
| Add new built-in templates | `bun scripts/seed-templates.ts --catalogue-only` |
| Locked out | `bun run admin reset-password admin [--no-2fa]` |
| Another time zone | `APP_TIMEZONE=Europe/Amsterdam` in `.env` |
| A platform blocks your server | `DISABLED_VIDEO_PLATFORMS=youtube` in `.env` |

## Tests and checks

```bash
bun run test
```

```bash
cd apps/web && bun run check
```

Some tests need a database, a browser or ffmpeg; never point `.env` at a database you care about
when running the full suite. CI runs the checks that need none of them
([`.github/workflows/check.yml`](.github/workflows/check.yml)).

## Responsible use

Ngomten can publish to Instagram and Facebook through Meta's official API. It can also download
media from public links, and publish through unofficial Instagram (`instagrapi`) and TikTok
(`autotok`) clients. Those platforms' terms may not allow this, accounts
can be limited, and the content you download belongs to its owners. You are responsible for how you
use it. YouTube often refuses downloads from server addresses;
`DISABLED_VIDEO_PLATFORMS=youtube` in `.env` turns its links off.

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Please report
security problems privately as described in [SECURITY.md](SECURITY.md).

## License

Ngomten is free software under the **GNU Affero General Public License v3.0 only**
([`LICENSE`](LICENSE)). If you run a modified version as a service for other people, you must offer
them its source code.

Bundled fonts keep their own licences (SIL Open Font License; see the licence files next to them).

**Trademarks:** the names and logos of Ngomten, Mokultur and Ngobrolin Kultur, and the brand
assets used by the example workspaces, are not covered by the AGPL. You may use them to refer to the
project, but please replace them with your own branding if you run a public service or a fork.

---

## Bahasa Indonesia

**Ngomten** (dari *ngonten*) adalah studio konten media sosial yang di-host sendiri: tempel link,
unggah video, atau tulis teks, lalu Ngomten menyiapkan Reels, carousel, atau post gambar lengkap
dengan caption AI, template brand, editor timeline, render di server, dan publikasi ke Instagram,
Facebook, dan TikTok. Ngomten dibuat dan dipakai setiap hari oleh redaksi Mokultur.

- **Mulai di local:** ikuti [panduan pull dan run](docs/local-pull-and-run.md).
- **Pasang di VPS:** ikuti [PRODUCTION.md](PRODUCTION.md).
- **Lisensi:** AGPL-3.0 — boleh dipakai, diubah dan dibagikan; kalau versi yang diubah dijalankan
  sebagai layanan untuk orang lain, kode sumbernya wajib ikut dibuka.
- **Merek:** nama dan logo Ngomten, Mokultur dan Ngobrolin Kultur tidak termasuk lisensi; ganti
  dengan brand Anda sendiri bila menjalankan layanan publik atau fork.
- **Kontribusi:** issue dan pull request boleh dalam bahasa Indonesia atau Inggris.
