# Audit editor Photo dan Reels (12 November 2026)

Audit ini membaca semua editor konten, mencatat ketidakkonsistenan dan hambatan, lalu mengurutkan
rekomendasi. Tidak ada kode yang diubah.

## Ringkasan

- **87% pekerjaan sebulan terakhir ada di Reels**, dan 64% di satu template: Classic White Reels.
  Template itu justru tidak punya Potong video dan timeline, yang hanya ada di Reels Card.
- **90% perubahan teks hanya di tiga kolom**: Judul, Sumber, Kategori. Ketiganya berada di tiga
  tugas rel yang berbeda.
- **Rel tugasnya sudah seragam** di semua editor, tetapi isi panelnya tidak: ukuran, logo, footer,
  dan waktu memakai kontrol, satuan, dan letak yang berbeda di tiap template.
- **Di ponsel, pratinjau Reels mengecil sampai hampir tak terlihat** saat panel terbuka, dan garis
  waktu putar disembunyikan.
- **Waktu tunggu terbesar adalah render video** (rata-rata 71 detik Classic White, 147 detik Reels
  Card). Itu kerja ffmpeg di server 2 core tanpa GPU, bukan soal bahasa pemrograman.
- **Rust tidak disarankan** untuk editor, web, atau worker. Yang mempercepat render adalah GPU
  lewat mesin render yang sudah dibangun.

## Cara audit

| Sumber | Isi |
|---|---|
| Inventaris langsung | 13 editor dibuka di pratinjau (hanya baca): tiap tugas rel diklik, kontrolnya dihitung sebelum dan sesudah "Opsi lanjutan", di 1440 px dan 375 px |
| Pembacaan kode | CarouselEditor, CanvaEditor, RankingListEditor, StudioShell dan komponen di bawahnya, dicocokkan dengan DESIGN.md |
| Data produksi | Workspace Mokultur, 30 hari terakhir: template yang dipakai, kolom yang diubah, lama render |
| Arsitektur | Jalur render gambar dan video, cara simpan, ukuran kode |

Butir bertanda **(belum dicoba)** berasal dari pembacaan kode dan belum saya jalankan.

## Data pemakaian (30 hari)

| Template | Konten | Bagian |
|---|---|---|
| Classic White Reels | 153 | 64% |
| Reels Card | 47 | 20% |
| Mokultur · Berita (photo) | 11 | 5% |
| Classic White Images | 6 | 2% |
| Kutipan + Gambar | 6 | 2% |
| Lainnya (11 template) | 17 | 7% |

| Kolom yang diubah | Kali |
|---|---|
| Judul (Reels) | 74 |
| Sumber (Reels) | 71 |
| Kategori (Reels) | 61 |
| Judul halaman (photo) | 14 |
| Tagline, sumber halaman | 8 |

| Render | Rata-rata | Terlama |
|---|---|---|
| Classic White Reels | 71 detik | 278 detik |
| Reels Card | 147 detik | 454 detik |
| Gambar | 1 sampai 2 detik | 2 detik |

Dari 222 render, 16 gagal, semuanya karena bug hari ini yang sudah diperbaiki.

## Yang sudah baik

- Rel yang sama di semua editor: Konten, Media, Brand, Pengaturan, dengan nama tugas yang sama.
- Klik bagian di pratinjau membuka tugasnya; tempel gambar dengan Ctrl+V; Saran AI untuk judul dan
  sumber; Cari gambar dengan AI.
- Urungkan dan Ulangi, duplikat halaman, brand kit, "Jadikan default template".
- Timeline Reels Card: geser, potong, snap, waveform, tombol panah.
- Simpan otomatis di semua editor, persen render, unggahan yang bisa dilanjutkan.

## Editor Photo

### Ketidakkonsistenan

| Konsep | Sekarang | Usul |
|---|---|---|
| Ukuran judul | Angka px di balik Opsi lanjutan; Ngobrolin memakai slider di depan; Reels memakai slider dan chip warna di depan | Slider dengan nilai px yang bisa diketik, di depan, di semua template |
| Warna penekanan judul | Ada kontrolnya hanya di Clean, Kit, News Poster, Single Image; Kutipan Card menggambarnya tanpa kontrol | Satu kontrol "Penekanan" di panel Judul |
| Logo | Pilihan, sakelar, dan `.seg` bercampur; Kutipan punya "Tanpa logo" dan "Tampilkan logo" sekaligus; "Posisi logo" muncul dua kali di Kutipan Card dan Tweet | Satu blok: logo mana, ukuran, posisi |
| Posisi gambar | FocusPad, slider X/Y (News New), dan pad Ranking yang tombol panahnya berlawanan arah | FocusPad di semua |
| Terapkan ke semua halaman | Seluruh gaya (Clean, Kit), hanya logo dan footer (lainnya), tidak ada (palet Ngobrolin); hanya Sumber yang punya Urungkan | Satu tombol dengan Urungkan |
| Slider | Sebagian menyimpan saat digeser, sebagian saat dilepas | Pratinjau saat digeser, simpan saat dilepas |
| Istilah | Foto dan Gambar, slide dan halaman bercampur; "Line height", "Background kotak", "Full image", "Header" | Gambar, halaman, dan istilah Indonesia |
| Kolom yang tidak dipakai desainnya | Kategori dan Subjudul di Kutipan Card; Subjudul di Kartu Fakta; tipografi, logo, dan footer umum di Ngobrolin | Sembunyikan kolom yang tidak digambar |

### Hambatan

| Temuan | Tingkat |
|---|---|
| Ukuran teks, warna, perataan, dan posisi logo semuanya di balik Opsi lanjutan, dan keadaan terbukanya tidak diingat | Sedang |
| Mengurutkan halaman: satu posisi per klik, tiap klik memuat ulang; tidak bisa diseret | Sedang |
| Hapus halaman memakai dialog bawaan browser dan tidak bisa diurungkan | Sedang |
| Urungkan tidak mencakup tempel gambar, terapkan ke semua, tambah, hapus, atau pindah halaman, dan ganti template | Sedang |
| "Terapkan gaya ini ke semua halaman" tanpa konfirmasi dan tanpa Urungkan | Sedang |
| Ganti template tidak mereset gaya per halaman, padahal pesannya "Gaya mengikuti template baru" | Sedang |
| Panel "Lainnya" kosong di Berita, Classic White Images, dan Kutipan + Gambar | Ringan |
| Ponsel: teks "Klik atau Ctrl+V untuk menempel gambar" menimpa judul, dan memakai kata untuk desktop | Ringan |
| Ranking: semua pengaturan menumpuk di "Lainnya" (40 tombol, 2 layar); tanpa Urungkan; tanpa Cari gambar | Ringan |
| Tombol Urungkan tersembunyi di ponsel dan di desain satu halaman | Ringan |
| Cari gambar dengan AI hanya membaca judul dan baris bawah cover, jadi halaman isi tidak memberi konteks | Ringan |

## Editor Reels

### Ketidakkonsistenan

| Konsep | Sekarang | Usul |
|---|---|---|
| Ukuran | Slider persen (Classic White), angka px (Reels Card, Highlight, Musik) | Slider dengan nilai yang bisa diketik |
| Ukuran logo | "Ukuran %", "Lebar px", "Tinggi px" | Satu satuan |
| Pilihan logo, footer, warna badge | Ada di Classic White dan News; tidak ada di Reels Card (hanya lewat "Terapkan brand kit") | Ada di semua |
| Waktu | Mulai + Durasi (kartu, sisipan), Dari–Sampai (potong), mulai–selesai tanpa label (subtitle, lirik) | Mulai–Selesai di semua |
| Format angka waktu | "4,5", "4.5 / 10.0 dtk", "0:12.3", "Detik 2.5" | "0:12,3" |
| Perataan di Reels Card | Pilihan tampil sebagai `left / center / right` | Kiri, Tengah, Kanan |
| Subtitle dan lirik | Lirik punya "Putar dari sini", sorotan baris aktif, dan tambah baris di posisi putar; subtitle tidak | Subtitle disamakan dengan lirik |
| Arti `**kata**` | Tebal, kotak warna, warna sorotan, atau miring, tergantung template | Petunjuk di tiap kolom menyebut efeknya |
| Kolom judul | TitleField lengkap, TitleField tanpa ukuran dan warna (Highlight), textarea biasa (Kutipan, cover) | TitleField di semua |
| Pemilih gambar | Dialog tanpa pencarian (foto inset), daftar di panel (sisipan), dropdown nama file (cover) | Satu pemilih, dengan Cari gambar |
| Tombol putar | Klik video memutar (Classic White) atau memilih (Reels Card); News tanpa garis waktu | Sama di semua |
| Batas aman bawah | Penggaris 670 px, peringatan kartu 420 px; kartu baru langsung kena peringatan | Satu angka |

### Hambatan

| Temuan | Tingkat |
|---|---|
| Classic White Reels tidak punya Potong video dan timeline | Tinggi |
| Ponsel: pratinjau mengecil sampai sekitar 40 px saat panel terbuka; garis waktu putar disembunyikan | Tinggi |
| Tidak ada pintasan putar (Spasi, J/K/L, panah per frame) | Sedang |
| Hasil render tidak bisa diputar di editor; render server tidak bisa dibatalkan | Sedang |
| Klik klip subtitle tidak menggulir ke barisnya; di luar Reels Card, baris subtitle tidak mencari posisi video | Sedang |
| Mengedit teks satu baris subtitle menghapus waktu per kata, jadi karaoke baris itu hilang | Sedang |
| Tiap sisipan menampilkan sekitar 12 kolom yang selalu terbuka | Sedang |
| Urungkan diabaikan saat fokus ada di kolom atau slider | Sedang |
| Reels Card: kolom angka yang dikosongkan menghentikan simpan otomatis dan menghilangkan kartu **(belum dicoba)** | Sedang |
| Cover: frame dipilih dari video sumber, tetapi diterapkan ke hasil render; pada video yang dipotong hasilnya bisa berbeda **(belum dicoba)** | Sedang |
| Urungkan setelah ganti template menyimpan pengaturan lama di template baru **(belum dicoba)** | Sedang |
| Render tidak selalu menyimpan perubahan terakhir dulu di Classic White, News, dan Kutipan **(belum dicoba)** | Sedang |
| Keterangan header "Classic White Reel" tetap tampil setelah template diganti ke Reels Card | Ringan |
| Panel "Lainnya" kosong di Reels Card dan Highlight | Ringan |
| Teks usang: "Media & Gaya", "tab Sumber" | Ringan |

## Lintas editor

- **Banner "Periksa sebelum dipublikasikan"** selalu tampil di atas editor dan mendorong semuanya ke
  bawah. Asal konten diubah 46 kali dari 258 konten.
- **Bilah bawah ponsel** berisi 10 sampai 14 tugas yang digulir ke samping.
- **Daftar Template** setinggi 3,6 sampai 4,4 layar di editor Reels.
- **Tugas ditentukan dari penanda di halaman**: blok tanpa penanda diam-diam masuk ke "Lainnya".
  Itu sebabnya beberapa tombol sulit ditemukan.

## Rekomendasi

Ukuran: K = kecil (jam), S = sedang (satu sampai dua hari), B = besar (beberapa hari).

Status per 24 Desember 2026: semua butir untuk pengguna selesai, kecuali kunci pencarian gambar khusus (nomor 30), yang sengaja tidak dibuat: gambar dari web baru dipakai 12 kali di November dan belum sekali pun di Desember. Nomor 18 tidak perlu diubah. Nomor 31, 32, dan 34 menyangkut susunan kode, tidak terlihat oleh pengguna, dan dikerjakan sambil lalu saat bagiannya disentuh.

### A. Perbaikan cepat

| # | Rekomendasi | Ukuran | Status |
|---|---|---|---|
| 1 | Ponsel: pratinjau Reels tetap terlihat saat panel terbuka, dan garis waktu putar ditampilkan | S | Selesai |
| 2 | Ponsel: placeholder gambar tidak menimpa judul dan memakai kata "Ketuk" | K | Selesai |
| 3 | Sembunyikan "Lainnya" yang kosong; pindahkan kontrol tanpa penanda ke tugasnya | K | Selesai (1 Desember 2026): tidak ada desain bawaan yang masih menyisakan pengaturan di Lainnya; dijaga `tests/editor_tasks_browser.test.ts` yang membuka semuanya, foto dan Reels |
| 4 | Reels Card: Kiri/Tengah/Kanan, dan kolom angka kosong tidak menghentikan simpan | K | Selesai |
| 5 | Keterangan header mengikuti template yang dipakai | K | Selesai |
| 6 | Rapikan istilah dan teks usang | K | Selesai |
| 7 | Satu cara menyembunyikan logo; hapus "Posisi logo" ganda | K | Selesai |
| 8 | Hapus halaman memakai dialog aplikasi dan bisa diurungkan | K | Selesai |
| 9 | Ganti template mereset gaya per halaman, atau pesannya diubah | K | Selesai (gaya per halaman direset; Kembalikan memulihkannya) |
| 10 | Satu angka batas aman bawah untuk penggaris dan peringatan kartu | K | Selesai: penggaris, peringatan, dan posisi bawaan kartu baru memakai 420 px (24 Desember 2026; sebelumnya kartu mulai di 245 px). Kartu yang sudah ada tetap di tempatnya |
| 11 | Banner asal konten menjadi chip di header | K | Selesai |

### B. Konsistensi kontrol

| # | Rekomendasi | Ukuran | Status |
|---|---|---|---|
| 12 | Satu pola ukuran (slider dengan nilai yang bisa diketik) untuk judul, kategori, sumber, logo, dan footer | S | Selesai (22 Desember 2026): `SizeField` di semua panel editor; angkanya bisa diketik |
| 13 | Photo: ukuran dan warna judul tampil di depan; Opsi lanjutan mengingat keadaannya | S | Selesai: ukuran di depan, Opsi lanjutan diingat, dan chip Hitam / Putih / Neon (22 Desember 2026) |
| 14 | Satu blok logo dan footer; Reels Card mendapat pilihan logo, footer, dan warna badge | S | Selesai (22 Desember 2026): `LogoField` dan `FooterField` di semua editor; Reels Card bisa memakai logo, gambar, dan teks footer sendiri. Warna badge sudah ada sejak 1 Desember |
| 15 | Satu model waktu Mulai–Selesai dan satu format angka | S | Selesai (22 Desember 2026): kata Mulai–Selesai dan format 0:12,3 di semua panel, bisa diketik. Fade audio, durasi fakta, dan posisi klip di lagu tetap dalam detik karena itu lama, bukan posisi di video |
| 16 | Satu pemilih gambar dengan Cari gambar di sisipan Reels, cover, foto inset, dan Ranking | S | Selesai (foto inset, baris Ranking, sisipan Reels, dan cover; sumbernya ikut ke caption) |
| 17 | Subtitle disamakan dengan lirik; klik klip menggulir ke barisnya | S | Selesai untuk Reels Card dan Classic White (baris aktif ditandai dan digulir, Putar dari sini, tambah baris di posisi putar) |
| 18 | Petunjuk `**kata**` menyebut efeknya di tiap kolom | K | Tidak diubah: petunjuk tiap kolom sudah menyebut efeknya |

### C. Percepatan kerja

| # | Rekomendasi | Ukuran | Status |
|---|---|---|---|
| 19 | Potong video dan timeline di Classic White Reels | B | Selesai (render potongan diuji di produksi: 7,5 detik sesuai) |
| 20 | Pintasan keyboard editor (Spasi, J/K/L, panah per frame, Ctrl+B, Delete) dan daftarnya di bantuan | S | Selesai (Spasi/K, panah, J/L, Home, S, Ctrl+B, Delete untuk sisipan dan potongan video) |
| 21 | Klik teks di pratinjau langsung memfokuskan kolomnya; ketik di pratinjau sebagai langkah berikutnya | S | Selesai: satu klik memfokuskan kolomnya, dua klik mengetik langsung di pratinjau |
| 22 | Judul, Sumber, dan Kategori dalam satu panel ringkas | S | Selesai untuk Reels (panel Judul memuat Kategori dan Sumber) |
| 23 | Halaman: seret untuk mengurutkan, pilih beberapa, salin gaya, terapkan ke semua dengan Urungkan | S | Selesai (15 November 2026, tahap 8 rencana kanvas) |
| 24 | Putar hasil render di editor; batalkan render; render beberapa konten sekaligus dari daftar Konten | S | Selesai: "Putar hasil" / "Lihat hasil" membuka file render di editor; "Batalkan" menghentikan render video di server; tombol "Render" untuk konten terpilih di daftar Konten |
| 25 | Duplikat output ke rasio lain (9:16 ke 4:5) | S | Selesai: "Duplikat output" untuk semua desain; "Duplikat sebagai 4:5 / 9:16" untuk Classic White, Kutipan + Gambar Reel, dan Ranking List |
| 26 | Preset: gaya teks tersimpan, warna terakhir dan warna brand di pemilih warna, preset sisipan | S | Selesai: warna terakhir dan warna brand, preset sisipan, dan gaya tersimpan untuk judul Reels, judul foto, dan teks desain builder (22 Desember 2026) |
| 27 | Audio: volume atau bisukan video sumber, fade, musik latar | B | Selesai (22 Desember 2026, tahap 7 rencana kanvas); satu lagu per reels |
| 28 | Timeline: snap ke posisi putar, zoom, belah klip, beberapa klip | B | Selesai (22 Desember 2026, tahap 3 dan 6 rencana kanvas), termasuk Gabung video |
| 29 | Panduan area aman TikTok | K | Selesai: Ruler caption punya pilihan TikTok (angka perkiraan) |
| 30 | Cari gambar: konteks dari halaman isi; kunci pencarian gambar khusus untuk hasil HD yang lebih stabil | K | Selesai untuk konteksnya: pencarian membaca judul dan isi halaman isi. Kunci khusus tidak dibuat (24 Desember 2026): fiturnya jarang dipakai, lihat status di atas |
| 35 | Rasio video hanya menawarkan yang benar-benar dirender. Ditemukan 13 November: Classic White dan Reels berita selalu dirender 1080 × 1920 walau editor menawarkan 4:5 dan 1:1 | S | Selesai untuk Classic White: 4:5 dirender 1080 × 1350 dan pratinjau sama dengan hasil render (diuji otomatis). 1:1 dan rasio lain di Reels berita dimatikan di editor karena memang tidak pernah dirender; menambahkannya butuh tata letak sendiri |

### D. Fondasi kode

| # | Rekomendasi | Ukuran | Status |
|---|---|---|---|
| 31 | Kontrol tiap template dideklarasikan sebagai daftar kolom, menggantikan rantai `if` per template | B | Belum |
| 32 | Satu bilah putar, satu timeline, dan satu lapisan seret untuk semua pratinjau | B | Belum |
| 33 | Satu antrean simpan untuk photo; render selalu menyimpan dulu; Urungkan mencakup halaman dan template | S | Selesai: render selalu menyimpan dulu, dan yang gagal tersimpan dikirim sekali lagi. Ctrl+Z mencakup urutan halaman, halaman yang ditambah atau dihapus (15 November 2026), lalu juga gambar yang ditempel, Sumber di semua halaman, brand kit, dan desain builder (24 Desember 2026). Langkah yang ditolak server tidak hilang |
| 34 | Komponen lama dipindah ke runes saat disentuh | bertahap | Berjalan saat komponen disentuh |

Kelompok D membuat kelompok B dan C murah: sekarang satu kontrol baru harus ditulis di 5 sampai 13
tempat (CanvaEditor 2.272 baris, CarouselEditor 1.858 baris, lima pratinjau yang masing-masing
mengulang 13 fungsi seret).

## Rust

Tidak disarankan menulis ulang editor, web, atau worker ke Rust.

| Bagian | Bukti hambatan | Yang harus dibangun ulang | Penilaian |
|---|---|---|---|
| Editor (UI) | Tidak ada; kerjanya tata letak DOM dan CSS di browser | 279 komponen Svelte | Tidak |
| Web dan API | Tidak ada catatan endpoint lambat | 158 endpoint, autentikasi, query | Tidak |
| Worker dan antrean | Job menunggu ffmpeg, Chromium, atau AI | Seluruh worker | Tidak |
| Overlay video | Hanya beberapa PNG yang diambil sekali | Mesin tata letak | Tidak |
| Encode video | Di sinilah waktunya habis, tetapi ffmpeg sudah native | Tidak ada | GPU, bukan Rust |
| Render gambar | 1 sampai 2 detik per gambar, 5 sampai 10 detik per carousel, di Chromium | 36 template HTML/CSS ditulis ulang dan dijaga sama dengan pratinjau | Tidak sepadan |

Yang mempercepat render video adalah encode dengan GPU. Mesin render untuk itu sudah ada, tetapi
PC ber-GPU belum pernah tersambung, jadi belum ada angka pembandingnya. Rust sudah dipakai di satu
tempat yang cocok: aplikasi tray Tauri untuk mesin render.

## Yang tidak tercakup

- Editor Template builder dan panel Caption tidak diaudit di sini.
- Sembilan template yang tidak dipakai 30 hari terakhir hanya dibaca kodenya, tidak dibuka.
- Kelambatan editor saat mengetik tidak diukur.
