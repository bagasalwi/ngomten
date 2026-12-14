# Editor native di aplikasi Android: rencana bertahap

Status: Tahap 0–4 selesai 14 Des 2026 (Android 0.10.0; ganti media dan baris Subtitle menyusul); berikutnya Tahap 5. Pengganti editor web di dalam aplikasi
(`EditorScreen`, WebView `/content/<id>`, Android 0.5.0+), yang tetap ada sebagai cadangan selama
rencana ini berjalan.

## 1. Arsitektur: kontrol native, gambar desain dari mesin template yang sama

Yang sudah ada di kode, dan yang menentukan rencana ini:

- Setiap template punya fungsi `render…Html(config)` di `packages/template-engine` (TypeScript
  murni): `renderReelsCardHtml`, `renderCleanReelHtml`, `renderReelsDesignHtml`,
  `renderMusicLayoutHtml`, `renderHighlightHtml`, `renderLayersHtml` (desain buatan), Kutipan,
  Stiker, Bincang, News, Tweet, dan lain-lain.
- Preview di editor web adalah `<iframe srcdoc>` berisi HTML dari fungsi itu (`TemplatePreview`,
  `ReelsCardPreview`, `CleanReelPreview`, …). Server merender video dan gambar dari **HTML yang
  sama** di Chromium.
- Isi desain disimpan di `content_outputs.config` (JSON per template) dan halaman carousel di
  `carousel_slides`; editor web menyimpan lewat `PATCH /api/outputs/:id` dan `/api/outputs/:id/slides`.

Maka editor native dibangun seperti ini:

| Bagian | Dibuat dengan |
|---|---|
| Header, panel tugas, bottom sheet, kolom isian, pilihan warna/font, daftar halaman, timeline, gestur (ketuk, geser, cubit), urungkan/ulangi, simpan otomatis | **Kotlin + Compose** (native) |
| Gambar desain di kanvas (piksel post/Reels) | **WebView kecil tanpa UI** yang menjalankan mesin template yang sama, diberi `config` dari Kotlin |
| Video di belakang desain, potong video, strip frame, gelombang suara | **Media3** (native) |

Kenapa tidak menggambar desain dengan Compose: dengan ~30 template HTML/CSS, itu berarti dua
renderer yang pelan-pelan berbeda, sehingga preview di HP tidak sama lagi dengan hasil render.
WebView Android memakai Chromium, mesin yang sama dengan server, jadi preview = hasil render.
Semua yang disentuh dan digeser tetap native: WebView hanya melaporkan kotak setiap bagian
desain (`data-part`), Compose menggambar seleksi dan menangani gestur di atasnya.

**Mesin template diambil dari server**, bukan dibundel di APK: server menyajikan satu file
`template-engine.<hash>.js` (dibuild dari `packages/template-engine`), aplikasi menyimpannya dan
memperbarui saat hash berubah. Template baru atau yang diubah di web langsung tampil benar di HP
tanpa rilis aplikasi.

## 2. Tahapan

Urutan mengikuti pemakaian (audit editor 12 Nov 2026): 87% konten adalah Reels, Classic White
Reels 64% dan Reels Card 20%, dan 206 dari 228 perubahan tercatat adalah **Judul, Sumber,
Kategori** pada desain Reels. Template yang belum dibuat native tetap dibuka di editor web.

### Tahap 0 · Mockup (± 1–2 hari)
Layar editor di kanvas desain "Ngomten Android": editor Reels (preview + timeline + bilah tugas),
panel Teks/Gaya/Logo/Media sebagai bottom sheet, seleksi di kanvas, editor carousel (strip halaman,
slot gambar), tampilan tablet (panel di samping). Diputuskan bersama sebelum kode.

### Tahap 1 · Fondasi (± 1 minggu) · selesai 14 Des

Dibuat: `apps/web/src/lib/app-preview/kit.ts` (dibundel Bun saat pertama diminta, `/api/app/preview-kit.js?v=<hash>`),
`GET /api/app/editor/:outputId`, `baseUpdatedAt` + 409 di `PATCH /api/outputs/:id`, penanda bagian
(`hitTargets`) di overlay Classic White. Aplikasi: `editor/PreviewSurface`, `NativeEditorViewModel`
(urungkan/ulangi, simpan otomatis 0,8 dtk, bentrok), `ConfigPaths`, layar uji `NativeEditorScreen`
(Pengaturan → Uji coba → Editor native). Preview Classic White dibandingkan dengan frame render MP4: sama.

- Server: build `template-engine` untuk browser + `GET /api/app/template-engine` (hash, file),
  dan memastikan `GET/PATCH /api/outputs/:id` cukup untuk editor (config + versi untuk deteksi
  bentrok bila web dan HP mengedit bersamaan).
- Aplikasi: `PreviewSurface` (WebView tanpa UI, jembatan JS: `setConfig`, `setTime`,
  `getBoxes`), model config sebagai JSON (edit per jalur, tidak perlu kelas per field),
  urungkan/ulangi, simpan otomatis dengan jeda, deteksi bentrok.
- Uji: screenshot preview per template dari data contoh (Roborazzi, seperti layar lain).

### Tahap 2 · Kerangka editor + Judul/Sumber/Kategori (± 1 minggu) · selesai 14 Des

Dibuat: header (status simpan, urungkan/ulangi, Render yang menyimpan dulu lalu memantau render),
panggung abu-abu, chip "Judul · Edit", pemutar + scrubber (kit: `play`, `seek`, `onTime`), bilah
tugas Teks · Lainnya, panel Teks di bawah preview (Judul + Tebal + Saran AI, Sumber, Kategori sebagai
chip), Lainnya → editor web. Editor aplikasi jadi bawaan untuk Classic White dan Reels Card
(Pengaturan → Editor untuk mematikan).

- Layar editor native: header (kembali, judul, urungkan/ulangi, Render), kanvas dengan zoom/pas,
  bilah tugas bawah, bottom sheet per tugas, status simpan.
- Panel **Teks** untuk Classic White Reels dan Reels Card: Judul (dengan teks tebal), Sumber,
  Kategori. Ketuk bagian di kanvas → panel dan kolomnya terbuka.
- Detail konten membuka editor native untuk dua template ini, lainnya tetap editor web.
- Hasil: 90% pengeditan nyata sudah native.

### Tahap 3 · Classic White + Reels Card lengkap (± 1–2 minggu) · selesai 14 Des

Dibuat: daftar kolom per template dari server (`fieldsFor` di kit, `fields` di `GET /api/app/editor`),
panel **Gaya** (Judul, Badge, Kredit, Kartu, Ukuran), **Logo** (logo + footer) dan **Media** (zoom,
isi bingkai, geser) sebagai kontrol native (`FieldControls`: angka, warna, pilihan, sakelar). Geser
bagian di kanvas: aturan per bagian (`dragRules` → `drag`), kit menggeser bagian selama jari bergerak
(`nudge`) dan menghitung nilai yang disimpan saat jari diangkat (`dragPatch`, dalam batas template:
kartu tetap di kanvas, video Classic White tetap di dalam lebar dan teks tidak ikut bergeser, seperti
di web). Belum: ganti video/gambar dari HP, cubit untuk zoom video (sekarang lewat kolom Zoom), waktu
tampil logo (ikut Tahap 4, timeline).

- Gaya: warna desain, brand kit, font, ukuran; Logo: pilihan dan waktu tampil; tata letak.
- Media: ganti video/gambar dari HP atau Aset, fokus dan potong area (crop) dengan gestur.
- Geser kartu/teks di kanvas (posisi tersimpan di config seperti di web).

### Tahap 4 · Timeline native (± 2 minggu) · selesai 14 Des

Dibuat: tugas **Waktu** (panel di bawah preview): penggaris yang bisa digeser untuk scrub, baris Kartu,
Logo, dan tiap Sisipan gambar, baris Video dengan bagian yang dipakai (Potong video), gelombang suara
(`/waveform`) dan strip frame (`MediaMetadataRetriever`), playhead, zoom − / + dan cubit. Badan klip
memindah, tepinya mengubah durasi, dengan snap seperti web (`TimelineMath`, porting `reels-timeline.ts`,
diuji); bilah pilihan: Mulai di sini, Akhir di sini, Sampai akhir / Pakai semua. Kit: `timeline`,
`timingPatch` (kunci config tetap dihitung kode web), kartu/logo/sisipan tampil sesuai waktu dan
pemutaran berulang di dalam bagian yang dipakai. **Media3 tidak dipakai**: video sudah diputar oleh
kit di WebView, sinkron dengan desain, jadi pemutar kedua hanya menambah masalah sinkron. Belum: baris
Subtitle (lirik ikut Tahap 7), sisipan baru dari HP.

- Pemutar Media3 sinkron dengan preview (putar, jeda, scrub).
- Baris Video (Mulai–Selesai, potong), Kartu (waktu kartu), Logo, Subtitle, Musik + gelombang
  suara, Sisipan gambar; strip frame dari video.
- Gestur: geser tepi klip, cubit untuk zoom timeline.

### Tahap 5 · Editor carousel dan gambar (± 2 minggu)
- Strip halaman: tambah, urutkan (seret), hapus, duplikat; jenis halaman (Tambah halaman).
- Slot gambar: dari HP/Aset/Cari gambar, fokus dan crop; teks per halaman; rasio 4:5 / 1:1.
- Template utama: Classic White Images, Mokultur · Berita, Kutipan, Judul Foto.

### Tahap 6 · Desain buatan (template builder) (± 2 minggu)
- Lapisan `tmpl_layers`: pilih, geser, ubah ukuran, putar, urutan lapisan, gaya teks tersimpan,
  ikon, gradasi, Gambar tetap.

### Tahap 7 · Template lainnya (bertahap, ± 2–4 minggu)
- Musik/lirik, Highlight, Kutipan + Gambar, Ranking, Tweet, Bincang, Stiker, News: per template
  sebuah **spesifikasi panel** (daftar kolom → jalur di config), supaya template berikutnya cukup
  ditulis sebagai data, bukan layar baru.

### Tahap 8 · Rapi dan lepas editor web (± 1 minggu)
- Tablet: panel di samping kanvas; landscape; ukuran huruf besar; TalkBack.
- Performa di HP kelas bawah (memori WebView, video 1080p).
- Editor web di aplikasi hanya untuk template yang belum native, lalu dihapus.

Perkiraan total: **± 3–4 bulan** kerja bertahap. Setiap tahap bisa dipakai begitu selesai.

## 3. Risiko dan jawabannya

| Risiko | Jawaban |
|---|---|
| Preview HP beda dengan render | Mesin template dan HTML yang sama, dari server; uji screenshot per template |
| Web dan HP mengedit bersamaan | Versi/`updatedAt` di setiap simpan; bentrok → tawarkan muat ulang |
| Config tiap template besar dan berubah | Edit sebagai JSON per jalur + spesifikasi panel per template; field yang tidak dikenal tetap utuh |
| Video berat di HP murah | Media3 dengan resolusi preview, WebView hanya untuk lapisan desain |
| Template baru di web | Tampil benar (mesin dari server); panel native menyusul, sementara editor web |

## 4. Keputusan yang dibutuhkan sebelum mulai

1. Arsitektur di atas (kontrol native + gambar desain dari mesin template yang sama), atau
   menggambar desain sepenuhnya dengan Compose (tidak disarankan).
2. Mulai dari Tahap 0 (mockup) dulu.
