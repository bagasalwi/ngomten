# Rencana: foto dipakai untuk konten video

Status: 24 Desember 2026. Tahap 1 selesai (Gabung video & foto di editor Reels); tahap 2–5 menunggu
persetujuan.

## Tujuan

Foto bisa menjadi bahan Reels, bukan hanya gambar tunggal atau carousel. Satu foto atau beberapa
foto menjadi video yang bergerak, lalu dipakai oleh template Reels mana pun.

## Yang sudah ada (dicek 24 Des)

- Renderer Reels sudah menerima foto sebagai media utama (`isVideoMedia` di
  `apps/video-renderer/src/render.ts`): foto diulang sebagai gambar diam dengan suara kosong, 5 detik
  untuk Classic White, `config.mediaDuration` untuk Reels Card dan beberapa layout lain.
- Di editor Reels, "Media sumber" sudah bisa memilih atau mengunggah gambar sebagai media utama.
- **Gabung video** (`JoinVideosDialog` → `POST /api/content/[id]/assets/join` → job `media.join` →
  `joinVideos`) membuat satu video sumber baru dari beberapa video. Semua template, timeline, Potong,
  Belah, subtitle, dan cover langsung bekerja pada hasilnya.
- **Audio** Reels (`config.audio`, `reel-audio.ts`): satu musik dari file unggahan, volume, fade.

Yang belum ada: foto tidak bergerak, lamanya tidak bisa diatur di Classic White, tidak ada cara
membuat satu video dari beberapa foto, dan Buat konten menolak Reels untuk unggahan foto ("Template
Reels butuh video").

## Cara kerja dasar

Foto diubah menjadi **video sumber biasa**, seperti Gabung video. Setiap foto menjadi beberapa
detik video dengan zoom pelan (bergantian masuk dan keluar), suara kosong, lalu disambung. Template
Reels tidak perlu diubah satu per satu, karena yang mereka terima tetap sebuah video.

## Tahap

1. **Gabung video & foto di editor Reels.** Dialog Gabung video menerima foto dari konten atau
   unggahan, dengan satu pilihan "Lama tiap foto" (1–10 detik, awal 3). Satu foto saja sudah boleh
   ("jadikan video"); hanya video tetap minimal dua. Maksimal 20 bagian, total 15 menit. Bentuk video
   mengikuti bagian pertama; foto dengan bentuk lain tampil utuh di atas latar buramnya sendiri.
   Tombolnya tampil juga saat media utama sebuah foto. Hasilnya langsung dipakai reel.
2. **Buat konten dari foto langsung jadi Reels.** Unggahan foto boleh memilih format Reels. Worker
   membuat videonya (kode tahap 1) dan memasangnya di Reels itu. Mulai dari template Reels juga bisa
   memakai foto.
3. **Gerak dan urutan per foto.** Lama per foto, gerak (zoom masuk, zoom keluar, geser, diam), titik
   fokus zoom, transisi antarbagian (potong, pudar), Isi penuh atau Utuh, dan urutan dengan seret.
   Pratinjau kecil tiap foto.
4. **Musik untuk reel foto.** Saat video berasal dari foto saja, editor langsung menawarkan musik
   (Audio yang sudah ada), volume musik awal penuh karena tidak ada suara lain, dan pilihan
   "Sesuaikan lama foto dengan musik".
5. **Carousel jadi Reels.** Dari konten gambar atau carousel: "Jadikan Reels" memakai halaman yang
   sudah dirender (atau foto sumbernya) sebagai urutan, lalu membuat desain Reels di konten yang sama.

Tiap tahap langsung dipakai dan dideploy sendiri.

## Tahap 1: di mana kodenya

- Aturan bersama: `packages/shared/src/join-videos.ts` (`joinListProblem`, `joinPhotoSeconds`,
  `joinedFileName`, `JOIN_ITEMS_MAX` 20, `JOIN_PHOTO_SECONDS` 1–10, awal 3).
- ffmpeg: `apps/video-renderer/src/join-videos.ts` (`photoClipFilter`: gambar pertama file, digambar
  dua kali lebih besar lalu `zoompan` dari tengah, 8%, masuk dan keluar bergantian; suara kosong).
  Ukuran foto dibaca `probeImageFile` (`probe.ts`).
- API: `POST /api/content/[id]/assets/join` menerima `photoSeconds`; job tetap `media.join`, satu kali
  coba. Aset baru `metadata.joined[].kind = "photo"` dan `fromPhotos: true` bila isinya foto saja.
- Editor: `JoinVideosDialog.svelte` (foto, gambar kecil, "Lama tiap foto"), tombol di Media sumber
  `CanvaEditor.svelte` ("Gabung video & foto" / "Buat video dari foto").
- Tes: `tests/join_videos.test.ts` (ffmpeg sungguhan), `tests/join_route.test.ts`.

## Keputusan yang diambil di tahap 1

- Satu lama untuk semua foto dulu; lama per foto masuk tahap 3.
- Gerak zoom 8% dan bergantian, supaya foto berurutan tidak terasa sama.
- Foto tidak dipotong agar memenuhi bingkai (sama seperti video yang bentuknya lain); pilihan Isi
  penuh masuk tahap 3.
