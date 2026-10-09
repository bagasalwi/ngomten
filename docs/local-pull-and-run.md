# Mokusocial — Pull dan Run di Local

Panduan ini untuk mengambil versi terbaru Mokusocial dari GitHub lalu menjalankan web app dan worker di mesin local.

> Jangan commit `.env`, API key, password, token, dump database mentah, atau file credential apa pun. Snapshot yang telah disamarkan dan disetujui tersedia di [packages/database/snapshots](../packages/database/snapshots/README.md).

## 1. Prasyarat

- Git
- Bun versi yang kompatibel dengan `bun.lock`
- MariaDB/MySQL
- `ffmpeg`
- `yt-dlp` jika ingin memproses source video tertentu
- Chromium Playwright jika memakai fitur render/video

Ubuntu/Debian:

```bash
sudo apt update
sudo apt install -y git mariadb-server ffmpeg yt-dlp
```

Jika Playwright belum memiliki Chromium:

```bash
bunx playwright install chromium
```

## 2. Pull versi terbaru

Jika repository belum ada:

```bash
git clone https://github.com/bagasalwi/mokusocial.git
cd mokusocial
```

Jika repository sudah ada:

```bash
cd /path/ke/mokusocial
git fetch origin
git checkout main
git pull --ff-only origin main
```

`--ff-only` mencegah Git membuat merge commit otomatis. Jika ada perubahan lokal yang belum disimpan, simpan atau stash dahulu:

```bash
git status
git stash push -u -m "local changes before pull"
git pull --ff-only origin main
```

## 3. Install dependency

```bash
bun install --frozen-lockfile
```

## 4. Siapkan environment local

```bash
cp .env.example .env
chmod 600 .env
```

Edit `.env` dan isi minimal konfigurasi local berikut. Gunakan database local, bukan database production:

```dotenv
NODE_ENV=development
HOST=127.0.0.1
PORT=3000
PUBLIC_APP_URL=http://localhost:3000
SESSION_SECRET=ganti-dengan-secret-local-minimal-32-karakter

DATABASE_URL=mysql://mokusocial_local:password@127.0.0.1:3306/mokusocial_local

AI_API_BASE=https://ai.sumopod.com/v1
AI_API_KEY=isi-api-key-jika-ingin-generate-ai
AI_MODEL=MiniMax-M2.7-highspeed

STORAGE_DRIVER=local
STORAGE_LOCAL_DIR=./storage
WORKER_POLL_INTERVAL_MS=2000
```

Jangan menyalin `.env` production ke local dan jangan memasukkan `.env` ke Git.

## 5. Buat database local

Contoh menggunakan MariaDB/MySQL:

```sql
CREATE DATABASE mokusocial_local CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'mokusocial_local'@'127.0.0.1' IDENTIFIED BY 'password';
GRANT ALL PRIVILEGES ON mokusocial_local.* TO 'mokusocial_local'@'127.0.0.1';
FLUSH PRIVILEGES;
```

Atau jalankan lewat client:

```bash
mysql -u root -p
```

## 6. Sinkronkan schema dan migration

Jika ingin memakai data aplikasi dari snapshot, ikuti [panduan restore snapshot tersamarkan](../packages/database/snapshots/README.md) dan lewati `db:push` / `db:seed` di bagian ini. Snapshot sudah menyertakan struktur tabel dan data aplikasi; password serta kredensial layanan harus diatur ulang secara lokal.

Untuk database local baru, jalankan:

```bash
bun run db:push
```

Script tersebut menjalankan `drizzle-kit push` dari package database menggunakan `DATABASE_URL` pada `.env`.

Migration SQL yang tersimpan di repository berada di:

```text
packages/database/drizzle/
├── 0001_create_contents.sql
├── 0002_add_user_session_version.sql
├── 0003_update_template_design_defaults.sql
├── 0004_add_mokultur_news_new_template.sql
└── 0005_client_render_attempts.sql
```

Untuk database local yang benar-benar baru, `db:push` adalah jalur praktis. Jangan menjalankan migration production secara membabi buta atau mengarahkan `.env` ke database production. Sebelum perubahan schema pada database berisi data, buat backup terlebih dahulu.

Opsional, isi data seed hanya pada database local baru:

```bash
bun run db:seed
```

Jangan jalankan `db:seed` pada database production atau database yang sudah berisi data penting.

Tes koneksi tanpa mengubah data:

```bash
bun --env-file=.env -e 'import { poolConnection } from "./packages/database/src/client.ts"; await poolConnection.query("SELECT 1"); console.log("database ok"); await poolConnection.end();'
```

## 7. Jalankan web dan worker

Terminal pertama — web:

```bash
bun run dev
```

Web biasanya tersedia di:

```text
http://localhost:3000
```

Terminal kedua — worker:

```bash
bun run worker
```

Web dan worker harus berjalan bersamaan. Web membuat job, sedangkan worker memproses job source, caption AI, render, dan output media.

Jika ingin menjalankan build production secara local:

```bash
bun run build
NODE_ENV=production HOST=127.0.0.1 PORT=3000 bun apps/web/build/index.js
```

Worker tetap dijalankan dari terminal lain:

```bash
NODE_ENV=production bun run worker
```

## 8. Validasi perubahan caption

Jangan menjalankan seluruh test suite secara sembarangan jika `.env` menunjuk ke database berisi data. Test worker dapat melakukan operasi database.

Untuk validasi caption yang aman dan terarah:

```bash
NODE_ENV=test bun test \
  tests/caption_another_tags.test.ts \
  tests/caption_fallback.test.ts \
  tests/caption_facts.test.ts \
  tests/caption_accuracy.test.ts
```

Validasi build web:

```bash
bun --cwd apps/web run build
```

## 9. Troubleshooting

### `git pull` ditolak karena perubahan lokal

Periksa perubahan:

```bash
git status
git diff
```

Simpan sementara jika memang diperlukan:

```bash
git stash push -u -m "before pull"
git pull --ff-only origin main
```

### Database connection refused

Pastikan MariaDB aktif dan `DATABASE_URL` menunjuk ke database local:

```bash
sudo systemctl status mariadb
```

### Port 3000 sudah dipakai

Gunakan port lain:

```bash
PORT=3001 bun run dev
```

Sesuaikan `PUBLIC_APP_URL` menjadi `http://localhost:3001` jika diperlukan.

### Worker tidak memproses job

Pastikan:

- worker sedang berjalan di terminal terpisah;
- web dan worker memakai `.env` yang sama;
- database local dapat diakses;
- tidak ada job lama yang rusak di database local.

### File media tidak ditemukan

Pastikan direktori storage ada dan sesuai dengan `STORAGE_LOCAL_DIR`:

```bash
mkdir -p storage
```

## 10. Sebelum membuat commit

```bash
git status --short
git diff --check
```

Pastikan file berikut tidak ikut di-commit:

```text
.env
.env.*
backups/
.hermes/
storage/
```
