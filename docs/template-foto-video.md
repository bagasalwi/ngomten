# Rencana: template foto dipakai untuk konten video

Status: 24 Desember 2026. Langkah 1 (renderer, "Jadikan video", editor dasar) selesai; langkah 2–4
menunggu persetujuan.

Catatan: ini permintaan yang sebenarnya. `docs/foto-jadi-video.md` (foto sebagai bahan Reels) adalah
salah baca dari permintaan ini; tahap 1–3 di sana tetap dipakai, tahap 4–5 di sana dijeda.

## Tujuan

Desain foto (gambar tunggal dan carousel: Berita, Kutipan, Tweet, Cahaya, Stiker, Bincang, Classic
White, Cinema, News Poster, dan lainnya) bisa dipakai untuk format video. Hasilnya video dengan
tampilan desain foto itu persis, dan video konten diputar di tempat foto utamanya.

## Cara kerja (langkah 1)

- Template bank `tmpl_photo_reel` (migrasi 0056, tipe video, tidak tampil di daftar template mana
  pun, sama seperti `tmpl_layers_reel`). Desainnya ikut di config tiap output: `photoTemplateId`,
  `photoSlideType`, `photoContent`, `photoStyle`, `photoTemplateName`, `photoOutputId`
  (`packages/template-engine/src/photo-reels.ts`).
- Ukuran video = ukuran template fotonya (1080 × 1350, atau 1080 × 1440 untuk Cahaya, Stiker,
  Bincang). Server selalu memakai ukuran itu, apa pun yang dikirim (`resolvePhotoReel`).
- Renderer (`apps/video-renderer/src/photo-reel.ts`): halaman difoto dua kali oleh Chromium, sekali
  dengan foto pengganti hitam dan sekali dengan foto pengganti putih (bentuknya sama dengan video).
  Bedanya adalah tempat foto: halaman menjadi satu lapisan PNG dengan lubang di tempat foto, dan
  bayangan, gradasi, tepi lembut, serta transparansi di atas foto tetap persis (`photoReelMatte`).
  Elemen yang menampilkan foto (gambar atau latar CSS) dibaca posisinya, object-fit / background-size,
  titik fokus, blur, dan grayscale. ffmpeg memasang video di tiap tempat itu, lalu lapisan halaman di
  atasnya (`photoReelPlacement`, `photoReelFilter`).
- Potong, Belah, Audio, subtitle otomatis, dan cover bekerja seperti reel lain.
- Halaman tanpa tempat foto (mis. "Teks saja" Classic White) ditolak saat render dengan pesan yang
  menyuruh memilih desain lain. Ranking List dan desain builder tidak ditawari.

## Langkah

1. **Renderer + cara membuat + editor dasar.** Selesai 24 Des.
   - `POST /api/outputs/[id]/video` ("Jadikan video" di menu "⋯" desain foto): halaman pertama desain
     foto + video terbaru konten (bukan hasil render) menjadi output video baru "<nama> · Video".
   - Editor Reels: pratinjau diam (halaman dengan satu frame video), panel "Desain foto" dengan "Buka
     desain foto" dan "Ambil ulang dari desain foto" (Urungkan di toast). Brand kit dan "Jadikan
     default template" tidak ditawari.
   - PATCH menjaga ukuran template dan memeriksa salinan halaman; output carousel tidak bisa menjadi
     reel ini; Buat output biasa menolak `tmpl_photo_reel` (harus lewat "Jadikan video").
   - Uji: `tests/photo_template_reel.test.ts` (matte, posisi, graph, config),
     `tests/photo_template_reel_api.test.ts` (Jadikan video, PATCH),
     `tests/photo_template_reel_render.test.ts` (render asli dengan Chromium + ffmpeg: video hijau
     dan merah hanya berbeda di tempat foto).
2. **Editor penuh.** Grup "Template foto" di panel Template editor Reels (ganti ke desain foto mana
   pun tanpa lewat desain foto dulu), kolom teks dan gaya desain foto langsung di editor Reels
   (tanpa "Ambil ulang"), pratinjau yang memutar video di tempat foto, klik bagian di pratinjau
   membuka panelnya.
3. **Buat konten.** Memilih desain foto untuk Reels langsung dari Buat konten (link video atau
   unggahan video), tanpa membuat desain foto dulu.
4. **Tambahan.** Versi 9:16 untuk desain 4:5 (latar diperpanjang atau ditata ulang), animasi masuk
   untuk judul dan teks, halaman carousel lain sebagai bagian video berikutnya.

## Diuji (langkah 1)

- 14 desain dari konten produksi (Cahaya, Kutipan, Stiker, Classic White, Tweet, Spotlight, Single
  Image, Bincang, Quote Card, Cinema, News Poster, News New, dan lainnya) dengan video mendatar dan
  tegak: tangkap 1,5–2,9 detik, encode 2–3,5 detik untuk 3 detik video, frame dicek satu per satu.
