# Ngomten — Pull dan Run di Local

Panduan ini untuk mengambil versi terbaru Ngomten dari GitHub lalu menjalankan web app dan worker di mesin local.

> Jangan commit `.env`, API key, password, token, dump database, atau file credential apa pun. Snapshot database, termasuk yang sudah disamarkan, tidak disimpan di Git: folder `packages/database/snapshots/` diabaikan. Lihat [snapshot tersamarkan](ops/sanitized-snapshot.md).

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
git clone https://github.com/bagasalwi/ngomten.git
cd ngomten
```

Jika repository sudah ada:

```bash
cd /path/ke/ngomten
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

DATABASE_URL=mysql://ngomten_local:password@127.0.0.1:3306/ngomten_local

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
CREATE DATABASE ngomten_local CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'ngomten_local'@'127.0.0.1' IDENTIFIED BY 'password';
GRANT ALL PRIVILEGES ON ngomten_local.* TO 'ngomten_local'@'127.0.0.1';
FLUSH PRIVILEGES;
```

Atau jalankan lewat client:

```bash
mysql -u root -p
```

## 6. Buat tabel dan isi data awal

Jika Anda punya snapshot tersamarkan dari server (berkasnya dikirim terpisah, tidak ada di Git), ikuti [panduan restore-nya](ops/sanitized-snapshot.md) dan lewati bagian ini.

Untuk database local yang masih kosong, jalankan dua perintah ini dari root repository:

```bash
bun run db:push
```

```bash
INITIAL_ADMIN_PASSWORD='ganti-minimal-16-karakter' bun run db:seed
```

`db:push` membuat semua tabel dari `packages/database/src/schema` dan menandai semua file migrasi sebagai sudah diterapkan (tabel `schema_migrations`). `db:seed` lalu mengisi:

- satu App Admin yang bisa login (username `admin`, password dari `INITIAL_ADMIN_PASSWORD`; username, email dan nama bisa diganti lewat `INITIAL_ADMIN_USERNAME`, `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_NAME`);
- satu workspace ("Workspace saya", atau nama dari `INITIAL_WORKSPACE_NAME`) dengan profil caption awal;
- semua template: katalog (bank template), daftar template tiap workspace dengan default tersimpannya, dan desain siap pakai Kaca + Kreatif di Template buatan.

Kedua perintah membaca `DATABASE_URL` dari `.env` di root. Jangan jalankan `db:seed` pada database production atau database yang sudah berisi data penting.

### Template saja

```bash
bun run db:seed:templates
```

Perintah ini hanya menambah template yang belum ada, jadi aman dijalankan lagi setelah `git pull` untuk mengambil template baru. Yang sudah ada tidak diubah. Dua pilihan:

- `bun scripts/seed-templates.ts --dry-run` menampilkan apa yang akan ditambah tanpa menulis apa pun;
- `bun scripts/seed-templates.ts --replace` juga menimpa template yang sudah ada dengan isi berkas seed. Default template yang Anda simpan di local akan hilang.

Isi template berasal dari `packages/database/seeds/templates.json`. Berkas itu dibuat dari database yang sedang berjalan dengan `bun --env-file=.env scripts/export-template-seed.ts`; jalankan lagi di server setelah menambah template atau mengubah default yang ingin ikut ke instalasi baru, lalu commit berkasnya. Berkas itu hanya memuat nama, warna brand dan pengaturan desain, tanpa konten, anggota atau kredensial.

### Perubahan struktur tabel setelah pull

`db:push` hanya dipakai untuk database kosong. Pada MariaDB, menjalankannya lagi di database yang sudah berisi tabel gagal dengan galat `Cannot read properties of undefined (reading 'checkConstraint')` dari drizzle-kit. Jika sebuah pull membawa berkas baru di `packages/database/drizzle/`, jalankan berkas itu ke database local:

```bash
mysql -u ngomten_local -p ngomten_local < packages/database/drizzle/00NN_nama.sql
```

Atau, kalau data local tidak penting, hapus database local, buat lagi, lalu ulangi `db:push` dan `db:seed`.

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

Login dengan username `admin` (atau `INITIAL_ADMIN_USERNAME`) dan password yang dipakai saat `db:seed`.

Terminal kedua — worker:

```bash
bun run worker
```

`bun run dev`, `bun run worker`, `bun run db:push` dan `bun run db:seed` membaca `.env` di root repository.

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
