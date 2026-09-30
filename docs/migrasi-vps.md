# Migrasi MokuSocial ke VPS baru

Panduan ini memindahkan aplikasi, database MySQL/MariaDB, dan berkas upload dari VPS lama ke VPS baru.

## Berkas yang sudah disiapkan di VPS lama

Jalankan dari root repo untuk melihat nama artefak:

```bash
ls -lh backups/migration/
```

Dump database `mokusocial` dibuat dari `DATABASE_URL` pada `.env`. Arsip upload berasal dari direktori aktif `/var/lib/mokusocial/uploads`. Kedua artefak berada di `backups/migration/`, yang sengaja diabaikan Git karena berisi data produksi.

Salin kode aplikasi dengan commit yang sama di kedua VPS. Salin dump, arsip upload, dan `.env` lewat SCP atau kanal transfer privat. Jangan unggah `.env` atau dump ke Git.

Contoh dari VPS baru, jalankan perintah transfer pada VPS lama dengan alamat dan user VPS baru:

```bash
scp /var/www/mokusocial/backups/migration/mokusocial-*.sql.gz USER@VPS_BARU:/tmp/
scp /var/www/mokusocial/backups/migration/mokusocial-uploads-*.tar.gz USER@VPS_BARU:/tmp/
scp /var/www/mokusocial/.env USER@VPS_BARU:/var/www/mokusocial/.env
```

Jika folder aplikasi belum ada, buat dahulu `/var/www/mokusocial` di VPS baru atau salin `.env` setelah checkout aplikasi. Pastikan permission `.env` hanya dapat dibaca root.

## Persiapan VPS baru

Pasang Bun, MariaDB/MySQL, FFmpeg, Chromium yang didukung Playwright, dan yt-dlp sesuai kebutuhan server. Di root repo:

```bash
bun install --frozen-lockfile
bun run build
```

Siapkan database kosong dan user khusus aplikasi melalui prompt MySQL/MariaDB:

```sql
CREATE DATABASE mokusocial CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'mokusocial'@'localhost' IDENTIFIED BY 'GANTI_DENGAN_PASSWORD_KUAT';
GRANT ALL PRIVILEGES ON mokusocial.* TO 'mokusocial'@'localhost';
FLUSH PRIVILEGES;
```

Sesuaikan `DATABASE_URL` di `.env` dengan host, user, password, dan nama database baru. Encode karakter khusus pada user/password sebagai URL encoding. Pertahankan `SESSION_SECRET` dari VPS lama agar sesi bertanda tangan yang ada tetap bisa diverifikasi.

## Pulihkan database dan upload

Di VPS baru, pilih nama dump yang sesuai dengan arsip upload dari migrasi yang sama, lalu pulihkan database:

```bash
gzip -dc /tmp/mokusocial-YYYYMMDD-HHMMSS.sql.gz | mysql -u mokusocial -p mokusocial
```

Upload di server lama menggunakan `/var/lib/mokusocial/uploads`. Pertahankan path ini pada `.env` baru, atau ubah `STORAGE_LOCAL_DIR` ke lokasi lain yang dapat dibaca dan ditulis oleh service.

```bash
mkdir -p /var/lib/mokusocial
tar -xzf /tmp/mokusocial-uploads-YYYYMMDD-HHMMSS.tar.gz -C /var/lib/mokusocial
```

## Aktifkan service

Salin unit systemd dari `deploy/mokusocial-web.service` dan `deploy/mokusocial-worker.service` ke `/etc/systemd/system/`. Sesuaikan `User`, lokasi Bun, `WorkingDirectory`, dan path `YT_DLP_PATH` dengan VPS baru. Salin konfigurasi Nginx dari `deploy/mokusocial.mokultur.com.nginx`, sesuaikan nama domain dan sertifikat TLS, lalu aktifkan:

```bash
systemctl daemon-reload
systemctl enable --now mokusocial-web.service mokusocial-worker.service
systemctl reload nginx
```

Periksa log dengan `journalctl -u mokusocial-web.service` dan `journalctl -u mokusocial-worker.service`, lalu pastikan login, database, media, render, dan domain berfungsi sebelum mengalihkan trafik.

## Konfigurasi env

`.env.example` mencantumkan variabel aplikasi beserta nilai contoh tanpa credential aktif. Mulai dari file itu hanya untuk instalasi baru. Untuk migrasi, gunakan `.env` VPS lama secara aman, lalu ganti `DATABASE_URL` agar menunjuk ke database di VPS baru. Tinjau ulang `PUBLIC_APP_URL`, konfigurasi storage, API AI, social publishing, serta path tool media sesuai lingkungan baru.

Jangan menjalankan `db:push` sebelum restore. Dump sudah memuat schema dan data; perubahan schema aplikasi sebaiknya diterapkan setelah salinan database dipastikan berjalan.
