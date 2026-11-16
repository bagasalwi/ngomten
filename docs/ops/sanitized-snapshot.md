# Snapshot database yang disamarkan

Snapshot berisi struktur dan data aplikasi dengan kredensial dihapus. Gunanya menjalankan Mokusocial
di mesin lain dengan konten yang nyata. Ini bukan backup: untuk backup lihat [backups.md](backups.md).

**Snapshot tidak disimpan di Git.** Repository ini publik, dan snapshot tetap memuat konten, caption,
dan riwayat aplikasi. Folder `packages/database/snapshots/` diabaikan Git; kirim berkasnya lewat jalur
pribadi (misalnya `scp`). Untuk database lokal yang hanya butuh template, pakai `bun run db:seed`
(lihat [local-pull-and-run.md](../local-pull-and-run.md)).

## Yang disamarkan

- Hash password dihapus. Nama, username, dan email pengguna diganti placeholder; ID dipertahankan agar
  referensi tetap cocok.
- API key, token, password, cookie, authorization header, kredensial akun sosial, serta kredensial
  dalam JSON/URL disamarkan. Nilai rahasia yang dikenal juga dicari di seluruh hasil SQL.
- Akun sosial dinonaktifkan. Job, render, atau publikasi yang masih aktif ditandai gagal agar tidak
  dijalankan ulang setelah restore.
- Konten, caption, template, metadata media, dan riwayat aplikasi **tetap ada**. Isi editorial tidak
  dianonimkan.
- File foto/video di storage tidak ikut. Dump hanya menyimpan referensinya.

## Membuat snapshot

Di server, dari root repository:

```bash
bun test tests/sanitized_dump.test.ts
bun --env-file=.env deploy/export-sanitized-db.ts packages/database/snapshots/mokusocial-YYYY-MM-DD.sanitized.sql.gz
```

Database sumber hanya dibaca, dalam satu transaksi InnoDB dengan snapshot konsisten. Exporter hanya
mendukung tabel dasar InnoDB dan berhenti jika ada view, trigger, routine, atau event. Di samping
arsip, ia menulis berkas `.json` berisi waktu, jumlah baris tiap tabel, dan checksum.

## Restore ke database lokal kosong

Hentikan worker lokal dulu. Gunakan database baru; SQL-nya tidak berisi `DROP TABLE`,
`CREATE DATABASE`, atau `USE`.

```bash
gzip -t packages/database/snapshots/mokusocial-YYYY-MM-DD.sanitized.sql.gz
mariadb -u root -p -e "CREATE DATABASE mokusocial_snapshot CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
gzip -dc packages/database/snapshots/mokusocial-YYYY-MM-DD.sanitized.sql.gz | mariadb -u root -p mokusocial_snapshot
```

Arahkan `DATABASE_URL` di `.env` lokal ke `mokusocial_snapshot`. Jangan jalankan `db:seed` sesudah
restore: konten dan template sudah ada. Struktur tabel mengikuti tanggal snapshot; kalau kode sudah
lebih baru, jalankan berkas SQL yang lebih baru dari `packages/database/drizzle/`.

Semua password dalam snapshot kosong. Buat password untuk satu admin di database hasil restore:

```bash
read -rsp 'Password admin lokal baru: ' SNAPSHOT_PASSWORD
export SNAPSHOT_PASSWORD
bun --env-file=.env -e '
import { poolConnection } from "./packages/database/src/client.ts";
try {
  const password = process.env.SNAPSHOT_PASSWORD;
  if (!password || password.length < 12) throw new Error("Gunakan password minimal 12 karakter");
  const [[database]] = await poolConnection.query("SELECT DATABASE() AS name");
  if (database.name !== "mokusocial_snapshot") throw new Error("Hanya untuk database mokusocial_snapshot");
  const hash = await Bun.password.hash(password, { algorithm: "argon2id" });
  const [result] = await poolConnection.execute("UPDATE users SET username=?, email=?, password_hash=?, session_version=session_version+1 WHERE role=? ORDER BY id LIMIT 1", ["admin-local", "admin-local@example.invalid", hash, "admin"]);
  if (result.affectedRows !== 1) throw new Error("Admin tidak ditemukan");
  console.log("Akun lokal siap: admin-local");
} finally { await poolConnection.end(); }
'
unset SNAPSHOT_PASSWORD
```

Isi API key dan konfigurasi layanan dengan kredensial lokal Anda, pakai `SESSION_SECRET` baru, dan
hubungkan ulang akun sosial hanya jika perlu.
