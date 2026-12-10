# Ngomten — Production Runbook

Dokumen ini menjelaskan deployment production untuk Ngomten: web app SvelteKit, background worker, MariaDB, dan media storage.

## 1. Arsitektur

Production menjalankan dua proses aplikasi yang berbagi environment dan database yang sama:

| Komponen | Tugas | Port |
| --- | --- | --- |
| Web | UI dan API SvelteKit | `3000` (internal) |
| Worker | Memproses source, AI Caption, Studio/Reels, dan job queue | — |
| MariaDB/MySQL | Data content, job, caption, output, dan audit | `3306` |
| Storage | Source media dan hasil render | local atau S3-compatible |

Gunakan reverse proxy (Nginx, Caddy, atau load balancer) untuk TLS dan domain publik. Jangan expose port database ke internet.

## 2. Prasyarat server

- Linux server dengan Bun versi yang kompatibel dengan lockfile repository.
- MariaDB/MySQL yang dapat diakses oleh aplikasi.
- `ffmpeg` untuk probing dan rendering video.
- `yt-dlp` untuk fallback download media X.
- Chromium yang dapat dijalankan Playwright. Jika browser tidak berada di lokasi default, set `CHROME_PATH`.
- Direktori storage persisten, atau bucket S3-compatible.
- Browser pengguna dashboard: Chrome/Edge 119+, Safari 16.4+, atau Firefox 128+ (UI memakai Tabler 1.6 dengan `light-dark()` dan relative color CSS).

Contoh instalasi dependency OS (Ubuntu/Debian):

```bash
sudo apt update
sudo apt install -y ffmpeg yt-dlp nginx
```

## 3. Checkout dan dependency

```bash
git clone <repository-url> /srv/ngomten
cd /srv/ngomten
bun install --frozen-lockfile
bunx playwright install chromium
```

Simpan source code di direktori yang tidak dihapus saat deployment. Storage local harus berada di luar direktori release jika deployment menggunakan symlink atau directory swap.

## 4. Environment production

```bash
cp .env.example .env
chmod 600 .env
```

Minimal ubah nilai berikut:

```dotenv
NODE_ENV=production
HOST=127.0.0.1
PORT=3000
PUBLIC_APP_URL=https://app.example.com
SESSION_SECRET=<random-secret-minimal-32-karakter>

DATABASE_URL=mysql://ngomten:<password>@127.0.0.1:3306/ngomten

AI_API_BASE=https://ai.sumopod.com/v1
AI_API_KEY=<production-api-key>
AI_MODEL=MiniMax-M2.7-highspeed

# Meta Graph API (Instagram/Facebook)
META_GRAPH_API_VERSION=v26.0

STORAGE_DRIVER=local
STORAGE_LOCAL_DIR=/var/lib/ngomten/uploads
WORKER_POLL_INTERVAL_MS=2000
```

Email (opsional, untuk Lupa password, link undangan anggota baru, dan pemberitahuan masuk dari
perangkat baru). Tanpa ini admin tetap membagikan password sementara. Uji lewat Pengaturan → Akun &
keamanan → "Kirim email uji".

```dotenv
SMTP_HOST=mail.example.com
SMTP_PORT=465
SMTP_USER=no-reply@example.com
SMTP_PASSWORD=<password-akun-email>
MAIL_FROM="Ngomten <no-reply@example.com>"
```

`SESSION_SECRET`, `DATABASE_URL`, dan `AI_API_KEY` wajib diganti dari contoh. Jangan commit `.env` atau API key ke repository.

### S3/MinIO (opsional)

Untuk storage object, gunakan konfigurasi berikut dan siapkan bucket terlebih dahulu:

```dotenv
STORAGE_DRIVER=s3
S3_ENDPOINT=https://s3.example.com
S3_REGION=auto
S3_BUCKET=ngomten
AWS_ACCESS_KEY_ID=<access-key>
AWS_SECRET_ACCESS_KEY=<secret-key>
STORAGE_PUBLIC_URL_BASE=https://cdn.example.com
```

Alternatif variable `MINIO_ENDPOINT`, `MINIO_BUCKET`, `MINIO_ACCESS_KEY`, dan `MINIO_SECRET_KEY` juga didukung.

## 5. Database dan migration

Buat database dan user dengan privilege minimum yang diperlukan, lalu backup database sebelum migration:

```bash
mysqldump --single-transaction --routines --triggers \
  -h 127.0.0.1 -u root -p ngomten > /var/backups/ngomten-$(date +%F-%H%M).sql
```

Jalankan migration data content satu kali pada database production:

```bash
mysql -h 127.0.0.1 -u root -p ngomten \
  < packages/database/drizzle/0001_create_contents.sql
```

Migration ini mengubah `content_projects` menjadi `contents`, memindahkan foreign key ke `content_id`, dan memperbarui payload job. Jangan menjalankannya ulang pada database yang sudah berhasil dimigrasikan.

`bun run db:push` hanya untuk database yang masih kosong (instalasi baru): perintah itu membaca `DATABASE_URL` dari `.env` di root dan membuat semua tabel. Pada database production yang sudah berisi tabel, perubahan struktur dijalankan lewat berkas SQL di `packages/database/drizzle/`, bukan `db:push` (di MariaDB perintah itu gagal saat membaca struktur yang ada).

```bash
bun run db:push
```

Validasi koneksi tanpa mengubah data:

```bash
bun --env-file=.env -e 'import { poolConnection } from "./packages/database/src/client.ts"; await poolConnection.query("SELECT 1"); console.log("database ok"); await poolConnection.end();'
```

### Sumber otomatis (`/sources`)

Migration aditif `packages/database/drizzle/0013_source_monitors.sql` membuat tabel `source_monitors` dan `source_monitor_items` (`CREATE TABLE IF NOT EXISTS`, aman diulang). Sebelum migration ini dijalankan, halaman `/sources` hanya menampilkan pemberitahuan dan worker melewati bootstrap poll.

- Worker menjalankan job `source-monitor.poll` yang menjadwalkan dirinya sendiri (paling lambat tiap 5 menit, hanya selama ada sumber aktif).
- YouTube (feed RSS resmi), RSS/Atom, dan X (lewat API publik FxTwitter) aktif tanpa konfigurasi.
- TikTok butuh yt-dlp 2025 ke atas (build 2024.04.09 di `/usr/bin` gagal membaca profil). Pasang yt-dlp terbaru (mis. `.tools/yt-dlp-2026.08.19` atau `YT_DLP_PATH`), lalu set `SOURCE_MONITOR_TIKTOK=1` di `.env` dan restart web + worker.

### Workspace (`0016_workspaces.sql`)

Migration 0016 membuat tabel `workspaces`, `workspace_members` dan `workspace_templates`, menambah `workspace_id` ke `contents`, `brand_kits`, `caption_profiles`, `source_monitors`, `social_accounts` dan `jobs`, lalu memindahkan semua data lama ke workspace `ws_mokultur` ("Mokultur"). Semua user menjadi anggota Mokultur (user `admin` → admin, lainnya → creator) dan default template saat ini disalin ke `workspace_templates`. Jalankan **sekali**, dengan web dan worker berhenti, setelah backup:

```bash
mysqldump --single-transaction --routines --triggers ngomten | gzip > backups/ngomten-before-0016-$(date +%Y%m%d-%H%M%S).sql.gz
mysql ngomten < packages/database/drizzle/0016_workspaces.sql
```

Kode baru membutuhkan migration ini (tanpa tabel `workspaces` semua halaman gagal), jadi urutannya: stop → backup → migration → build → start. SQL rollback ada di header file migration. Bukti migrasi bisa diulang pada salinan data dengan `scripts/verify-0016.ts` (hanya mau berjalan pada database `*_preview`/`*_test`).

File di `/api/storage/...` tetap publik dan tidak dicek per workspace: renderer, crawler sosial dan tag `<img>`/`<video>` memuatnya tanpa sesi. Path berisi ID konten/output yang tidak tercantum di halaman workspace lain, tetapi siapa pun yang memegang URL-nya bisa membukanya.

`bun run db:seed` hanya ditujukan untuk database baru/non-production dan tidak boleh dijalankan pada database production yang sudah berisi data. Isinya: satu App Admin, workspace Mokultur dan Ngobrolin Kultur, profil caption, dan semua template. `bun run db:seed:templates` hanya menambah template yang belum ada (katalog, daftar per workspace, desain siap pakai) dan tidak mengubah yang sudah ada; lihat [docs/local-pull-and-run.md](docs/local-pull-and-run.md). Setelah menambah template atau mengubah default yang perlu ikut ke instalasi baru, perbarui berkas seed dengan `bun --env-file=.env scripts/export-template-seed.ts` dan commit hasilnya.

## 6. Build dan start

Build semua workspace:

```bash
bun run build
```

Build butuh sekitar 1,8 GB memori JavaScript, pas di batas bawaan Node pada server 4 GB. Kalau build
berhenti dengan `JavaScript heap out of memory`, jalankan dengan
`NODE_OPTIONS=--max-old-space-size=2560 bun run build` (tombol Pembaruan aplikasi sudah memakainya).

Start web app hasil adapter-node:

```bash
NODE_ENV=production HOST=127.0.0.1 PORT=3000 bun build/index.js
```

Start worker pada proses/host terpisah:

```bash
NODE_ENV=production bun run worker
```

Web dan worker harus berjalan bersamaan. Web hanya membuat/enqueue job; worker yang mengeksekusi download source, AI Caption, dan pembuatan output video.

## 7. Contoh systemd

Simpan environment production di `/etc/ngomten/ngomten.env`, lalu batasi permission:

```bash
sudo install -m 600 .env /etc/ngomten/ngomten.env
```

`/etc/systemd/system/ngomten-web.service`:

```ini
[Unit]
Description=Ngomten Web
After=network.target mariadb.service
Requires=mariadb.service

[Service]
Type=simple
User=ngomten
Group=ngomten
WorkingDirectory=/srv/ngomten
EnvironmentFile=/etc/ngomten/ngomten.env
ExecStart=/usr/local/bin/bun build/index.js
Restart=always
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/ngomten-worker.service`:

```ini
[Unit]
Description=Ngomten Worker
After=network.target mariadb.service
Requires=mariadb.service

[Service]
Type=simple
User=ngomten
Group=ngomten
WorkingDirectory=/srv/ngomten
EnvironmentFile=/etc/ngomten/ngomten.env
ExecStart=/usr/local/bin/bun run worker
Restart=always
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
```

Aktifkan dan cek log:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now ngomten-web ngomten-worker
sudo systemctl status ngomten-web ngomten-worker
sudo journalctl -u ngomten-web -u ngomten-worker -f
```

## 8. Reverse proxy Nginx

```nginx
server {
    listen 80;
    server_name app.example.com;

    client_max_body_size 500M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

Pasang TLS menggunakan Certbot atau certificate manager yang dipakai platform hosting.

## 9. Smoke test setelah deploy

```bash
curl -fsS https://app.example.com/ > /dev/null
curl -fsS https://app.example.com/api/content
systemctl is-active --quiet ngomten-web
systemctl is-active --quiet ngomten-worker
```

Uji alur end-to-end dengan satu source kecil:

1. Buat content dari URL X, upload, atau text.
2. Pastikan job `content.process` muncul dan worker mengambilnya.
3. Pastikan status berubah dari `preparing` ke `caption_ready`/`editing`.
4. Untuk video, pastikan caption dan draft Studio & Reels dibuat otomatis.
5. Render output sebelum publish. Output berstatus `draft` tidak boleh dipublish.

## 10. Pembaruan dari halaman Pengaturan

App Admin bisa memperbarui instalasi dari **Pengaturan → Pembaruan aplikasi**: "Periksa pembaruan" menampilkan commit baru di `origin/<branch>`, "Perbarui sekarang" menjalankan `scripts/self-update.sh`. Skrip itu mengikuti urutan deploy manual:

1. Pemeriksaan: checkout bersih, bisa fast-forward. Kalau tidak, berhenti sebelum menyentuh layanan.
2. Layanan dihentikan (`ngomten-web`, `ngomten-worker`). Aplikasi tidak bisa dibuka selama beberapa menit.
3. Bila pembaruan membawa berkas baru di `packages/database/drizzle/`: database dicadangkan ke `backups/ngomten-before-update-<waktu>.sql.gz`.
4. `git merge --ff-only`, `bun install --frozen-lockfile`, berkas migrasi baru dijalankan berurutan, `apps/web` dibangun ulang.
5. Layanan dinyalakan dan dicek lewat `SELF_UPDATE_HEALTH_URL`.

Kalau satu langkah gagal setelah layanan berhenti, kode dikembalikan ke commit sebelumnya, build yang tadi berjalan dipasang lagi (disimpan sementara di `apps/web/build.prev-update`), dan layanan dinyalakan kembali. Migrasi yang sudah telanjur berjalan **tidak** dibatalkan; nama berkasnya dan lokasi cadangan tampil di kartu. Catatan lengkap ada di `.update/update.log`.

Mengaktifkan (sekali, lewat SSH):

```dotenv
SELF_UPDATE=1
# Hanya bila berbeda dari bawaan:
# SELF_UPDATE_SERVICES=ngomten-web ngomten-worker
# SELF_UPDATE_SYSTEMCTL=systemctl --user
# SELF_UPDATE_HEALTH_URL=http://127.0.0.1:3005/login
```

Syarat di server:

- Layanan web berjalan sebagai unit `systemd --user` milik pemilik checkout (dengan `loginctl enable-linger <user>`), karena pembaruan dimulai lewat `systemd-run --user` supaya tidak ikut mati saat layanan web dihentikan.
- User itu bisa `git fetch` tanpa ditanya kata sandi (deploy key tanpa passphrase), dan punya `python3`, `curl`, `flock`, serta `mysql`/`mysqldump` bila ada migrasi.
- Migrasi yang butuh langkah khusus (memindahkan data, verifikasi seperti 0016–0020) tetap dijalankan dengan skrip deploy-nya sendiri lewat SSH; tombol ini hanya menjalankan berkas SQL apa adanya.
- Migrasi yang sudah pernah dijalankan dengan tangan sebelum kodenya ditarik akan dijalankan lagi oleh pembaruan dan bisa gagal (pembaruan lalu kembali ke versi sebelumnya). Untuk kasus itu, tarik lewat SSH.

Mencoba tanpa mengubah apa pun: `CHECK_ONLY=1 bash scripts/self-update.sh`, lalu baca `.update/status.json`.

Pemasangan pertama fitur ini tetap lewat SSH (kode ini harus sudah ada di server), termasuk migrasi 0047 dan 0048 bila belum dijalankan.

## 11. Operasional dan rollback

- Pantau `ngomten-web` dan `ngomten-worker` melalui systemd/log aggregation.
- Backup MariaDB dan storage secara terjadwal; keduanya diperlukan untuk recovery content.
- Gunakan satu worker aktif per database kecuali memang sudah menguji concurrency/locking job.
- Saat deploy: backup → pull release → `bun install --frozen-lockfile` → migration (jika ada) → `bun run build` → restart web dan worker.
- Sebelum deploy: `apps/web/scripts/preview.sh` (build + preview di port 3006, lalu smoke test SSR otomatis). Jangan deploy kalau muncul `SMOKE FAILED`.
- Setelah restart: `cd apps/web && SMOKE_URL=https://mokusocial.mokultur.com bun --env-file=../../.env scripts/smoke.ts` harus `N/N pages OK` (hanya request GET).
- Tes yang menulis ke database (`worker`, `canva_workflow`, `render`, dan tes `RUN_*_DB_TESTS` lainnya) hanya jalan bila flag-nya `=1` **dan** `DATABASE_URL` menunjuk database bernama `…_test` atau `…_preview`, mis. `RUN_WORKER_DB_TESTS=1 bun --env-file=.env.preview test tests/worker.test.ts`. Terhadap database produksi tes ini selalu dilewati.
- Jika build gagal, jangan restart service yang sedang sehat. Jika runtime gagal, kembalikan release code dan restore backup database hanya bila migration sudah mengubah data secara tidak kompatibel.
- Set `MOCK_PUBLISHING` hanya untuk staging/test; jangan mengaktifkannya di production.
