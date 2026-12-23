# Ngomten — Pasang di server sendiri

Panduan memasang dan merawat Ngomten di satu server Linux. Versi langkah-demi-langkah dengan tombol
salin ada di <https://ngomten.bagas.directory/panduan/>.

## 1. Gambaran

| Bagian | Tugas | Wajib |
| --- | --- | --- |
| Web (`apps/web`, SvelteKit) | Tampilan dan API, port `3000` di 127.0.0.1 | ya |
| Worker (`apps/worker`) | Unduh sumber, caption AI, transkripsi, render, publikasi | ya |
| MariaDB 10.11+ / MySQL 8 | Data | ya |
| Penyimpanan | Disk server, atau bucket S3/R2/MinIO | ya |
| Reverse proxy (Caddy/Nginx) | HTTPS dan domain | ya |
| Layanan publikasi (`apps/social-service`, Python) | Posting ke Instagram/TikTok | tidak |
| Steel (`deploy/ngomten-steel.service`) | Jendela login TikTok | tidak |

Server 2 vCPU / 4 GB RAM cukup. Semua bagian berjalan sebagai **systemd user unit** milik satu
akun (contoh di sini: `ngomten`, checkout di `~/ngomten`). Hanya susunan ini yang mendukung
pembaruan dari Pengaturan dan jendela login TikTok.

## 2. Prasyarat

```bash
sudo apt update
sudo apt install -y git curl unzip ffmpeg mariadb-server python3 rsync
sudo adduser --disabled-password --gecos "" ngomten
sudo loginctl enable-linger ngomten        # user unit tetap jalan tanpa login
sudo -iu ngomten                           # langkah berikutnya sebagai akun ini
curl -fsSL https://bun.sh/install | bash   # Bun 1.4+ di ~/.bun
```

Perlu ffmpeg 6.1 atau lebih baru (Ubuntu 24.04 sudah).

## 3. Kode dan dependensi

```bash
git clone https://github.com/bagasalwi/ngomten.git ~/ngomten
cd ~/ngomten
bun install --frozen-lockfile
bunx playwright install chromium
sudo bunx playwright install-deps chromium   # dari akun yang boleh sudo
```

Chrome/Chromium yang sudah terpasang di sistem juga dipakai bila ada (atau isi `CHROME_PATH`).

## 4. Database

```bash
sudo mariadb -e "
  CREATE DATABASE ngomten CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  CREATE USER 'ngomten'@'127.0.0.1' IDENTIFIED BY 'PASSWORD';
  GRANT ALL PRIVILEGES ON ngomten.* TO 'ngomten'@'127.0.0.1';"
```

Jangan buka port 3306 ke internet.

## 5. Pengaturan (`.env`)

```bash
cp .env.example .env && chmod 600 .env
openssl rand -hex 32      # SESSION_SECRET
openssl rand -base64 32   # STORAGE_SECRETS_KEY
```

Yang wajib diisi:

```dotenv
DATABASE_URL=mysql://ngomten:PASSWORD@127.0.0.1:3306/ngomten
NODE_ENV=production
HOST=127.0.0.1
PORT=3000
PUBLIC_APP_URL=https://konten.example.com
ORIGIN=https://konten.example.com        # wajib di balik proxy: tanpa ini semua tombol simpan ditolak
BODY_SIZE_LIMIT=500M                     # tanpa ini unggahan video gagal (bawaan 512 KB)
SESSION_SECRET=<openssl rand -hex 32>
STORAGE_DRIVER=local
STORAGE_LOCAL_DIR=/var/lib/ngomten/uploads
STORAGE_SECRETS_KEY=<openssl rand -base64 32>
```

`sudo install -d -o ngomten -g ngomten /var/lib/ngomten` membuat folder datanya. Karakter khusus di
kata sandi database harus di-*percent-encode* (`@` → `%40`).

**Simpan `SESSION_SECRET`, `STORAGE_SECRETS_KEY`, dan `SOCIAL_SECRETS_KEY`.** Mengganti
`SESSION_SECRET` mengeluarkan semua orang dan mematikan verifikasi dua langkah; dua kunci lainnya
membuka kunci bucket dan sesi Instagram/TikTok. Cadangan harian (§11) ikut menyimpannya.

Semua pengaturan lain (zona waktu, alat, publikasi, push) dijelaskan di `.env.example`.

## 6. Tabel dan admin pertama

```bash
bun run db:push
INITIAL_ADMIN_PASSWORD='minimal-16-karakter-acak' INITIAL_WORKSPACE_NAME='Nama brand' bun run db:seed
```

`db:push` membuat semua tabel di database kosong **dan** menandai semua file migrasi sebagai sudah
diterapkan (tabel `schema_migrations`), jadi pembaruan nanti hanya menjalankan migrasi baru.
`db:seed` membuat App Admin `admin`, satu workspace, profil caption awal, dan semua template.
Keduanya hanya untuk database baru.

## 7. Build

```bash
bun run build
```

Butuh sekitar 2,7 GB memori dan swap yang bebas, selama 2–3 menit. Di Linux dengan systemd, build
berjalan dalam batas: paling banyak memori bebas dikurangi 350 MB dan 70% swap bebas, prioritas rendah,
15 menit. Kalau kurang, yang berhenti hanya build-nya ("memori tidak cukup"); aplikasi dan database
tetap jalan. Server 4 GB perlu swap 2 GB. Tanpa systemd (Docker, macOS) build berjalan tanpa batas.

## 8. Layanan

```bash
mkdir -p ~/.config/systemd/user
cp deploy/ngomten-web.service deploy/ngomten-worker.service deploy/ngomten-backup.service deploy/ngomten-backup.timer ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now ngomten-web ngomten-worker ngomten-backup.timer
curl -sI http://127.0.0.1:3000/login | head -1     # HTTP/1.1 200 OK
journalctl --user -u ngomten-web -u ngomten-worker -f
```

Kalau `systemctl --user` mengeluh soal bus, buka sesi dengan `sudo machinectl shell ngomten@` atau
`export XDG_RUNTIME_DIR=/run/user/$(id -u)`.

## 9. Domain dan HTTPS

Arahkan DNS ke server, lalu pakai `deploy/Caddyfile.example` (Caddy mengurus sertifikat sendiri) atau
`deploy/ngomten.nginx` (dengan certbot). Keduanya meneruskan ke `127.0.0.1:3000` dan, untuk jendela
login publikasi, `/social-view/*` ke `127.0.0.1:3021`.

## 10. Masuk dan cek

1. Buka `https://konten.example.com/login`, masuk sebagai `admin`.
2. **Status sistem** (menu Admin aplikasi, `/status`) memeriksa database dan migrasi, worker,
   penyimpanan, `ORIGIN`/`BODY_SIZE_LIMIT`, ffmpeg, Chromium, yt-dlp, transkripsi, AI, riset web,
   email, push, publikasi, dan pembaruan, masing-masing dengan cara membereskannya.
3. **Pengaturan → AI untuk caption**: pilih provider, isi API key, Tes koneksi AI. AI di server
   sendiri (Ollama, vLLM) tidak butuh key.
4. **Brand → Panduan singkat**: nama, topik konten, logo, warna, font, desain, gaya caption.

`GET /healthz` (publik) menjawab `{"ok":true,"database":true,"worker":true}` untuk monitor.

## 11. Cadangan dan pemulihan

`ngomten-backup.timer` menjalankan `scripts/backup-daily.sh` tiap 03.17 ke `/var/lib/ngomten/backups`
(atur dengan `BACKUP_DIR`): dump database (14 hari), **kunci** (`.env` dan pengaturan penyimpanan,
mode 600, 14 hari), dan snapshot folder unggahan (7 snapshot, hard link). Semuanya di disk yang sama:
salin juga ke tempat lain (rclone, rsync ke server lain).

Memulihkan ke server baru: pasang sampai §4, kembalikan `.env` dari arsip kunci, lalu

```bash
gunzip -c ngomten-<waktu>.sql.gz | mysql ngomten
rsync -a /backup/uploads/<tanggal>/ /var/lib/ngomten/uploads/
bun run db:migrate        # menjalankan migrasi yang lebih baru dari cadangannya
```

lalu §7–§9.

## 12. Pembaruan

**Dari Pengaturan** (App Admin, `SELF_UPDATE=1` di `.env`): Periksa pembaruan → Perbarui sekarang.
`scripts/self-update.sh` menghentikan layanan, mencadangkan database bila ada migrasi, menarik kode,
`bun install`, `bun run db:migrate`, menambah template bawaan yang baru, memasang Chromium baru bila
Playwright naik versi, build, lalu menyalakan dan mengecek lagi (`SELF_UPDATE_HEALTH_URL`, bawaan
`/login`). Gagal di tengah jalan: kode dan build lama dikembalikan otomatis. Syarat: user unit dengan
linger dan `git fetch` tanpa kata sandi.

**Lewat SSH:**

```bash
cd ~/ngomten && git pull --ff-only
bun install --frozen-lockfile
bun run db:status && bun run db:migrate
bun scripts/seed-templates.ts --catalogue-only    # template bawaan baru saja, tanpa workspace
bun run build
systemctl --user restart ngomten-web ngomten-worker
```

Kalau `git pull` menolak karena riwayat repo publik ditulis ulang (jarang, diumumkan di rilis) dan
tidak ada perubahan sendiri di server: `git fetch origin && git reset --hard origin/main`.

**Instalasi dari sebelum ada `schema_migrations`:** setelah semua migrasi sampai versi itu
diterapkan, tandai sekali dengan `bun run db:migrate --baseline`. Tanpa itu `db:migrate` menolak
berjalan supaya file lama tidak dijalankan ulang.

## 13. Akun terkunci

```bash
bun run admin list
bun run admin reset-password admin            # password sementara, keluar dari semua perangkat
bun run admin reset-password admin --no-2fa   # juga mematikan verifikasi dua langkah
bun run admin create pemilik pemilik@example.com --name "Pemilik"
```

Password sementara tampil sekali dan wajib diganti saat masuk.

## 14. Fitur tambahan

| Fitur | Yang perlu |
| --- | --- |
| Impor link TikTok, Facebook, video X | `bash deploy/install-yt-dlp.sh` (salinan teruji di `.tools/`, ditemukan otomatis) |
| Subtitle otomatis | `scripts/setup-whisper.sh`, atau API Groq/OpenAI di Pengaturan → Transkripsi audio |
| Email (Lupa password, undangan) | `SMTP_*` dan `MAIL_FROM`; uji di Pengaturan |
| Bucket R2/S3 | Pengaturan → Penyimpanan (butuh `STORAGE_SECRETS_KEY`), lalu Pindahkan file lama |
| Notifikasi push | `bun scripts/generate-vapid-keys.ts`, isi `VAPID_*` |
| Posting Instagram/TikTok | `docs/social-publishing.md`, `deploy/ngomten-social.service` (dan Steel untuk TikTok) |
| Zona waktu selain WIB | `APP_TIMEZONE=Europe/Amsterdam` (nama IANA) |
| Platform yang menolak unduhan dari server | `DISABLED_VIDEO_PLATFORMS=youtube` |
| Mesin render di PC lain | halaman Mesin render (`/render-nodes`) |

## 15. Catatan operasional

- Satu worker per database.
- Render berjalan di worker dengan prioritas rendah (`Nice=10`): editor tetap lancar.
- Tes yang menulis ke database hanya jalan dengan flag `RUN_*_DB_TESTS=1` **dan** database bernama
  `…_test`/`…_preview`. `bun test` tanpa argumen memuat `.env` di root: jangan jalankan di server
  produksi tanpa database tes.
