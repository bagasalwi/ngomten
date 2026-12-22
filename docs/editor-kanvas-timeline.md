# Rencana: editor kanvas dan timeline (cara kerja Canva, Figma, CapCut)

Status: rancangan, 15 November 2026. Belum ada kode yang diubah. Menunggu persetujuan dan empat
keputusan di bagian akhir.

Rencana ini melanjutkan `docs/audit-editor-2026-11-12.md`. Nomor "audit" di bawah merujuk ke tabel
rekomendasi di dokumen itu.

## Tujuan

Mengedit konten di Ngomten terasa seperti di Canva dan CapCut:

1. **Mengubah langsung di gambar.** Klik teks lalu ketik di tempat; seret elemen; tarik pegangan
   untuk mengubah ukuran. Panel di samping tetap ada, sebagai tempat pengaturan yang lebih rinci.
2. **Satu timeline untuk semua Reels.** Potong, geser, belah, snap, zoom, beberapa klip, dan audio,
   dengan bentuk dan pintasan yang sama di setiap template.
3. **Satu cara kerja untuk photo dan Reels**, di desktop dan di ponsel.

## Bukan tujuan

- Menyalin seluruh fitur Canva atau CapCut. Transisi antar klip, keyframe, filter, dan stiker
  animasi tidak masuk rencana ini (lihat "Nanti, kalau diminta").
- Bahasa baru atau layanan baru. Tidak ada Go, Rust, atau microservice tambahan: kerja editor ada
  di browser, dan waktu render habis di ffmpeg yang sudah native.
- Mengganti mesin gambar. Pratinjau dan hasil render tetap memakai HTML yang sama, supaya yang
  terlihat di editor sama dengan file yang keluar.
- Editor kedua yang berjalan berdampingan. Editor yang sekarang diubah bertahap; tiap tahap
  langsung dipakai.

## Yang sudah ada

Rencana ini tidak mulai dari nol. Sebagian besar bahannya sudah dibangun, tetapi terpisah-pisah.

| Sudah ada | Di mana | Kekurangannya |
|---|---|---|
| Tiga kolom: rel tugas, pratinjau, panel | `StudioShell.svelte` | Pratinjau hanya bisa diklik untuk membuka panel |
| Kanvas bebas: seret, 8 pegangan ukuran, putar, garis snap, zoom, ratakan, Urungkan | `builder/LayerBuilder.svelte` (936 baris) | Hanya di halaman Template builder dan "Edit desain konten ini", terpisah dari editor konten; teks tidak bisa diketik di tempat |
| Timeline: baris per layer, geser dan potong klip, snap, gelombang suara | `ReelsTimeline.svelte` + `reels-timeline.ts` | Hanya di Reels Card, Musik, dan Classic White; tanpa zoom, belah klip, atau beberapa klip |
| Seret dan pegangan sudut di pratinjau | Reels Card, Highlight, Musik, desain Reels (`element-edit.ts` dipakai sebagian) | Tiap pratinjau menulis ulang fungsi seretnya sendiri |
| Klik teks di pratinjau memfokuskan kolomnya | semua editor | Mengetik tetap di panel |
| Desain per konten (`config.layerDoc`), Tata letak, panel elemen, Tinggi, Waktu kartu | desain builder (Kaca, Kreatif) | Diubah lewat slider, belum lewat seret |
| Urungkan / Ulangi, pintasan putar, simpan otomatis | semua editor | Urungkan belum mencakup tambah, hapus, dan urut halaman |

Yang perlu diingat dari data pemakaian (30 hari): 87% konten adalah Reels, 64% memakai Classic
White Reels, dan 90% perubahan teks ada di Judul, Sumber, dan Kategori. Karena itu urutan tahap di
bawah mendahulukan mengetik di tempat dan timeline Reels.

## Bentuk editor

Tata letaknya tidak berubah banyak, karena tiga kolomnya sudah seperti Figma. Yang berubah adalah
apa yang bisa dilakukan di kolom tengah dan di bawahnya.

Desktop, Reels:

```
┌──────┬───────────────────────────────────────┬──────────────────┐
│ Rel  │  bilah atas: Urungkan, zoom, Render   │ Panel            │
│ tugas│ ┌───────────────────────────────────┐ │ (properti elemen │
│      │ │                                   │ │  yang dipilih)   │
│ Judul│ │   kanvas: klik, seret, pegangan,  │ │                  │
│ Media│ │   ketik di tempat                 │ │ Ukuran huruf     │
│ Brand│ │   ┌ bilah kecil di atas elemen ┐  │ │ Warna            │
│ ...  │ │   └ font · ukuran · warna ·  ⋯ ┘  │ │ Posisi           │
│      │ └───────────────────────────────────┘ │ ...              │
│      ├───────────────────────────────────────┤                  │
│      │ ▶ 0:04,2 / 0:31,0      − zoom +       │                  │
│      │ Video  ▓▓▓▓▓▓▓▓▓▓│▓▓▓▓▓▓▓▓▓▓▓▓▓▓      │                  │
│      │ Kartu      ▓▓▓▓▓▓▓▓                   │                  │
│      │ Gambar           ▓▓▓▓                 │                  │
│      │ Subtitle ▓▓ ▓▓▓ ▓▓ ▓▓▓▓ ▓▓            │                  │
│      │ Audio  ▁▃▅▇▅▃▁▁▃▅▇▇▅▃▁                │                  │
└──────┴───────────────────────────────────────┴──────────────────┘
```

Photo memakai bentuk yang sama; tempat timeline diisi strip halaman (seret untuk mengurutkan).

Ponsel:

```
┌──────────────────────┐
│ ← Judul konten   ⋯   │
│ ┌──────────────────┐ │
│ │     kanvas       │ │  ketuk elemen: bilah kecil muncul
│ │                  │ │  seret: pindah; cubit: ubah ukuran
│ └──────────────────┘ │
│ ▶ ──●─────────────── │  timeline ringkas (satu baris, bisa dibuka)
│ ┌──────────────────┐ │
│ │ lembar panel     │ │
│ └──────────────────┘ │
│ Judul Media Brand ⋯  │
└──────────────────────┘
```

## Prinsip

1. **Yang terlihat adalah yang dirender.** Setiap kemampuan baru di kanvas atau timeline punya
   pasangannya di render, dan diuji dengan membandingkan hasil render dengan pratinjau.
2. **Tiga tingkat kebebasan, satu cara pakai.** Desain builder bebas penuh. Template tetap
   (Classic White, Reels Card, Musik) hanya bisa digeser dan diubah ukurannya sejauh templatenya
   mengizinkan. Bagi pemakai, caranya sama: pilih, seret, tarik pegangan.
3. **Panel tidak dibuang.** Panel menjadi "properti" elemen yang dipilih. Yang sering dipakai naik
   ke bilah kecil di atas elemen.
4. **Tiap tahap berdiri sendiri**: diuji, di-deploy, dan berguna walau tahap berikutnya belum ada.
5. **Ponsel ikut di setiap tahap**, bukan tahap tersendiri di akhir.

## Tahap

Ukuran: K = jam, S = satu sampai dua hari, B = beberapa hari, BB = lebih dari seminggu. Ini
perkiraan kasar; tiap tahap mendapat rencana rinci sendiri sebelum dikerjakan.

### Tahap 0. Mockup yang bisa diklik (K)

Empat artboard yang bisa dicoba (Reels dan photo, desktop dan ponsel): bilah kecil di atas
elemen, ketik di tempat, timeline baru, strip halaman. Tidak menyentuh aplikasi.

Dibuat 15 November 2026 sebagai kanvas desain: https://claude.ai/artifact/2aNyMAL59rq2jfCy5w5eKQ
(privat; tekan Play di tiap artboard untuk mencoba). Menunggu tanggapan.

Selesai bila: Anda sudah melihatnya dan menyetujui bentuknya, atau memberi koreksi.

### Tahap 1. Satu lapisan kanvas dan satu bilah putar (B) · audit 32

Mengangkat pilih, seret, pegangan ukuran, garis snap, dan zoom dari `LayerBuilder` menjadi satu
komponen bersama, lalu memasangnya di semua pratinjau menggantikan fungsi seret masing-masing.
Bilah putar (tombol putar, waktu, garis waktu) juga menjadi satu komponen.

- Yang Anda dapat: perilaku yang sama di semua template (klik memilih, klik dua kali memutar atau
  mengetik, Esc melepas pilihan), dan zoom kanvas di editor konten.
- Belum ada kemampuan baru yang besar; tahap ini yang membuat tahap 2 sampai 5 murah.
- Risiko: perilaku seret yang sekarang (kartu, logo, sisipan) berubah tanpa sengaja. Dijaga dengan
  tes untuk tiap pratinjau sebelum fungsinya diganti.

Rencana rinci dan status (15 November 2026):

| Bagian | Isi | Status |
|---|---|---|
| 1a | Satu bilah putar (`PlaybackBar`) di delapan pratinjau Reels, satu format waktu "0:04,2 / 1:44,3", bilah melipat ke dua baris di kolom sempit | Selesai, deploy `bilah-putar` (8580755) |
| 1b | Zoom kanvas di editor Reels dan photo: − / + (Pas, 150%, 200%, 300%), Ctrl + scroll, bingkai tetap dan desain bergulir di dalamnya, seret tetap tepat saat diperbesar | Selesai |
| 1c | Satu lapisan seret untuk semua pratinjau | Dipindah ke tahap 4 |

Catatan 1c: pratinjau sudah berbagi bingkai pilihan (`SelectionFrame`), bilah ukuran, hitungan
pegangan sudut (`element-edit.ts`), dan Esc untuk melepas pilihan. Yang masih disalin adalah
kerangka seret (mulai, gerak, lepas) di lima pratinjau, sedangkan hitungan posisinya memang khusus
tiap desain. Menyatukannya paling tepat dikerjakan saat kanvas `LayerBuilder` diangkat ke editor
konten (tahap 4), karena di sanalah lapisan bersama itu punya pemakai kedua. Mengerjakannya
sekarang berarti menebak bentuknya. Tahap 2 (ketik di tempat) tidak bergantung padanya.

### Tahap 2. Ketik di tempat (B) · audit 21

Klik dua kali teks di kanvas, lalu ketik. Berlaku untuk judul, kategori, sumber, rangkuman, dan
teks tambahan, di photo dan Reels, di semua template.

- `**kata**` tetap berlaku; teks yang dipilih bisa ditebalkan dengan Ctrl+B.
- Teks yang ukurannya menyesuaikan kotak tetap menyesuaikan saat diketik.
- Kolom di panel tetap ada dan selalu sama isinya.
- Ponsel: ketuk dua kali, papan ketik muncul, kanvas tetap terlihat di atasnya.
- Risiko: tiap pratinjau digambar di dalam `iframe`, jadi kursor, pilihan teks, dan Urungkan
  harus dijembatani dengan hati-hati. Ini bagian tersulit dari tahap ini.

Status (15 November 2026): selesai.

| Bagian | Isi | Status |
|---|---|---|
| 2a | Klik dua kali judul, kategori, sumber, atau teks lain membuka kolom tepat di atas teksnya; yang diketik masuk ke kolom panel yang sama, jadi panel, pratinjau, simpan, dan Urungkan ikut. Esc, Ctrl + Enter, atau klik di luar untuk selesai; Ctrl + B di judul. Berlaku di Classic White, Reels Card, Highlight, Kutipan + Gambar, desain builder, dan editor photo; di ponsel dengan ketuk dua kali | Selesai |
| 2b | Kolom memakai gaya teks yang sebenarnya, juga bila yang diklik adalah pembungkusnya (baris kategori, kotak layer desain builder); tanda hias seperti tanda kutip besar membuka teks yang didampinginya | Selesai |
| 2c | Dicoba di browser: Musik (lirik dan Now Playing: judul lagu, kategori, kredit), Reels kutipan (kutipan), Reels fakta (label) | Selesai |

Cara kerjanya: kolom di atas teks adalah wajah kedua dari kolom panel. Kolom panel dicari dari
teksnya, bukan dari nama kolom per template, sehingga template baru ikut tanpa kode tambahan.
Yang diketik tetap teks mentah (termasuk `**kata**`); hasil akhirnya terlihat begitu selesai.

### Tahap 3. Satu timeline untuk semua Reels (B) · audit 15, 28 (sebagian)

Timeline yang sama di bawah kanvas untuk setiap template Reels, termasuk Kutipan, Highlight,
Reels berita, dan desain builder (kartu melayang dengan Waktu kartu menjadi klip).

- Zoom timeline, snap ke posisi putar, Delete menghapus klip, satu format waktu ("0:12,3"), dan
  satu model Mulai–Selesai.
- Ponsel: timeline ringkas satu baris yang bisa dibuka penuh.
- Yang belum di tahap ini: belah klip dan beberapa klip (tahap 6).

Status (15 November 2026):

| Bagian | Isi | Status |
|---|---|---|
| 3a | Di semua timeline: format waktu "0:07,3", zoom − / + (¼× sampai 8×, juga Ctrl + scroll), snap ke posisi putar, Delete menghapus klip sisipan, tombol lipat jadi satu baris (di ponsel terlipat sendiri bila barisnya lebih dari tiga) | Selesai |
| 3b | Desain builder dengan kartu melayang mendapat timeline: klip Kartu yang digeser atau dipotong menulis Waktu kartu | Selesai |
| 3c | Satu model Mulai–Selesai di panel (kartu dan logo Reels Card, tiap sisipan gambar, Waktu kartu desain builder): isian Durasi diganti Selesai, sama dengan klip di timeline | Selesai |
| 3d | Potong video dan baris Video di semua desain Reels (Highlight, Kutipan + Gambar, desain builder, Reels berita / kutipan / fakta / Compare, Musik), di render dan di pratinjau; potongan tidak lagi hilang saat editor dibuka ulang, dan frame cover diambil dari detik yang benar | Selesai (22 Desember 2026) |

### Tahap 4. Kanvas bebas untuk desain builder di editor konten (B)

Desain Kaca, Kreatif, dan template buatan sendiri bisa diseret dan diubah ukurannya langsung di
editor konten, tanpa pindah ke "Edit desain konten ini".

- Bilah kecil di atas elemen: font, ukuran, warna, ratakan, sembunyikan, duplikat.
- Daftar layer di panel (urutan, kunci, sembunyikan).
- Aturan yang sudah ada tetap dipakai: Tinggi kotak video menurunkan kartu dan teks, isi tidak
  keluar bingkai, "Jadikan default template" menyimpan ke templatenya.
- Halaman "Edit desain konten ini" tetap ada untuk pekerjaan besar (menambah layer baru).

Status (15 November 2026):

| Bagian | Isi | Status |
|---|---|---|
| 4a | Kanvas di editor Reels dan photo untuk desain builder: tekan lalu seret elemen dalam satu gerakan, garis snap, pegangan (tinggi untuk video atau foto dalam kotak, lebar untuk teks, sudut untuk yang lain), tombol panah, Esc, klik dua kali untuk mengetik. Aturan panel tetap berlaku: kartu kaca membawa isinya, logo membawa kapsulnya, teks di kartu bergerak sendiri | Selesai |
| 4b | Bilah kecil di atas kartu elemen yang dipilih: ukuran huruf, tiga warna, rata, Ketik, sembunyikan untuk teks; Terang / Gelap untuk kartu kaca; sembunyikan untuk logo, footer, dan foto. Pilihan font tetap di panel | Selesai |
| 4c | Urutan lapisan di panel Tata letak: pilih lapisan, maju / mundur satu lapis, kunci, sembunyikan / tampilkan | Selesai |
| 1c | Hitungan snap dipakai bersama oleh Template builder dan kanvas editor konten (`layer-canvas.ts`) | Selesai untuk snap; kerangka seret lima pratinjau template tetap ikut tahap 5 |

### Tahap 5. Seret terbatas di template tetap (B) · audit 12, 14 (sebagian)

Classic White, Reels Card, Musik, Highlight, Kutipan: elemen yang boleh pindah (kartu, logo,
sisipan, kotak video, footer) diseret dan diubah ukurannya lewat lapisan kanvas yang sama. Elemen
yang letaknya diatur template tetap bisa dipilih dan diketik, tetapi tidak bisa diseret; saat
dicoba, muncul keterangan singkat kenapa.

Bergantung pada keputusan 1 di bawah: bila Classic White dibangun ulang sebagai desain layer,
tahap ini mengecil dan Classic White ikut bebas seperti tahap 4.

Status (15 November 2026). Classic White tetap template tetap (keputusan 1 belum dijawab, jadi
usul saya yang berlaku).

| Bagian | Isi | Status |
|---|---|---|
| 5a | Satu kerangka seret (`press-drag.ts`) untuk Classic White, Reels Card, Musik (dua pratinjau), Highlight, dan desain Reels; garis tengah merah yang sama dengan kanvas builder, muncul hanya saat elemen tepat di tengah (desain Musik dan desain Reels sebelumnya tidak punya garis) | Selesai |
| 5b | Keterangan singkat di atas pratinjau saat seret tidak diizinkan: elemen yang hanya bisa naik-turun ditarik ke samping, lirik di posisi Tengah, bagian template yang letaknya diatur template (template photo, Kutipan), lapisan builder yang dikunci atau mengisi bingkai | Selesai |
| 5c | Kutipan + Gambar (Reels): kotak video diseret naik-turun di pratinjau (nilai yang sama dengan "Posisi video"), tombol panah, klik membuka Media | Selesai |
| Belum | Pegangan ukuran untuk kotak video Kutipan (bentuk Bebas), snap ke elemen lain di template tetap, seret di template photo tetap (tahap 8) | Belum |

### Tahap 6. Belah klip dan beberapa klip (BB) · audit 28

Video sumber bisa dibelah di posisi putar, bagiannya dibuang atau digeser, dan beberapa video
disusun berurutan dalam satu Reels.

- Sebelum itu: saat upload, worker membuat video proxy ringan dan strip thumbnail, supaya
  menggeser di timeline terasa langsung dan klip punya gambar kecil seperti di CapCut.
- Render: susunan klip menjadi satu graf ffmpeg (potong lalu gabung), berlaku untuk semua template.
- Pratinjau: klip diputar bersambung di browser; bila sambungannya tidak mulus, beralih ke
  WebCodecs.
- Subtitle, lirik, kartu, dan sisipan mengikuti waktu hasil susunan, bukan waktu video sumber.
- Risiko terbesar di seluruh rencana: semua yang berwaktu (subtitle, karaoke per kata, Waktu
  kartu, cover) sekarang menganggap satu video sumber. Tahap ini dimulai dengan uji kecil yang
  boleh dibuang, untuk memastikan pratinjau dan render tetap sama.

Status (22 Desember 2026; rancangan rinci di `docs/superpowers/plans/2026-12-22-editor-clips-audio.md`):

| Bagian | Isi | Status |
|---|---|---|
| 6a | Belah di posisi putar (gunting di timeline, S, atau "Belah di sini"), buang bagian (Delete), tarik ujungnya, ubah urutannya di panel; pratinjau mengikuti bagian-bagiannya, render menyambungnya tanpa file perantara. Subtitle, lirik, kartu, dan sisipan tetap menempel di gambarnya: detiknya selalu detik video sumber | Selesai |
| 6b | Gabung video: beberapa video satu konten menjadi satu video sumber baru (2 sampai 8 video, 15 menit), dibuat worker | Selesai |
| Belum | Video proxy ringan dan strip thumbnail di baris Video; WebCodecs untuk sambungan yang lebih mulus di pratinjau (lompatannya sekarang jeda sekejap) | Belum, bila terasa perlu |

### Tahap 7. Audio (B) · audit 27

Baris Audio di timeline: volume atau bisukan video sumber, fade masuk dan keluar, musik latar dari
file yang diunggah, dan volume musik turun otomatis saat ada suara bicara.

Status (22 Desember 2026): selesai. Tugas Audio di semua desain Reels: volume 0–200%, bisukan, fade
masuk dan keluar untuk suara video; satu musik latar (MP3, M4A, WAV, OGG, FLAC sampai 40 MB) dengan
volume, detik mulai, ulangi, fade, dan mengecil saat video bersuara. Terdengar di pratinjau, tampil
sebagai baris Musik di timeline. Belum: beberapa lagu dalam satu reels.

### Tahap 8. Halaman photo seperti Canva (S) · audit 23, 33

Strip halaman: seret untuk mengurutkan, pilih beberapa, salin dan tempel gaya, terapkan ke semua
dengan Urungkan. Ctrl+Z mencakup tambah, hapus, dan urut halaman.

Status (15 November 2026):

| Bagian | Isi | Status |
|---|---|---|
| 8a | Seret halaman di strip ke tempat baru (mouse atau pena; garis menunjukkan tempat jatuhnya; strip bergulir di ujung), Alt + ← → pada halaman yang difokuskan. Ctrl+Z dan Ctrl+Shift+Z mencakup urutan halaman, halaman yang ditambah atau diduplikat, dan halaman yang dihapus (kembali di tempatnya, dengan teks, gambar, dan gayanya) | Selesai |
| 8b | Pilih beberapa halaman (Ctrl + klik menambah atau melepas, Shift + klik memilih rentang); bilah di atas strip: Duplikat, Hapus, Batal. Keduanya satu langkah Urungkan. Hanya dengan mouse dan keyboard | Selesai |
| 8c | Salin gaya halaman (menu "…", Ctrl+Alt+C) dan tempel ke halaman yang dipilih (Ctrl+Alt+V, atau tombol di bilah pilihan). "Terapkan gaya ke semua halaman", "Terapkan logo & footer ke semua halaman", dan Tempel gaya masing-masing satu langkah Urungkan, dengan tombol Urungkan di notifikasinya. Tidak untuk desain builder, Ranking List, dan News New | Selesai |
| Catatan | Di layar sentuh, seret jari menggulir strip; halaman dipindah dengan tombol ‹ › | |

### Tahap 9. Preset dan pemilih warna (S) · audit 26, 29

Gaya teks tersimpan, warna terakhir dan warna brand di pemilih warna, preset sisipan, dan panduan
area aman TikTok di kanvas.

Status (15 November 2026):

| Bagian | Isi | Status |
|---|---|---|
| 9a | Di bawah setiap kolom warna (`HexColorControl`): warna brand (Aksen, Tinta, Sorotan), lalu sampai delapan warna yang terakhir dipakai di perangkat itu | Selesai. Kolom warna di panel desain builder dan dua chip warna Classic White masih kolom warna biasa |
| 9b | "Ruler caption" punya pilihan Instagram atau TikTok. Angka TikTok (160 atas, 120 kanan, 480 bawah) adalah perkiraan dari panduan pihak ketiga; TikTok tidak menerbitkan angka tetap untuk posting biasa | Selesai |
| 9c | Gaya tersimpan untuk judul di editor Reels: ukuran, warna, jarak baris, dan jarak huruf disimpan dengan nama, dipakai bersama satu workspace (maksimal 12), satu klik untuk memakainya di konten lain | Selesai: judul Reels (15 November), judul foto dan teks desain builder (22 Desember 2026), satu daftar untuk ketiganya |
| 9d | Preset sisipan gambar: Penuh, Kartu tengah, Pojok kanan atas, Stiker kiri bawah | Selesai. Preset buatan sendiri belum ada |

## Urutan dan ketergantungan

```
0 mockup ─► 1 lapisan kanvas ─► 2 ketik di tempat ─► 4 kanvas bebas ─► 5 seret terbatas
                 │
                 └─► 3 satu timeline ─► 6 belah + banyak klip ─► 7 audio

8 halaman photo dan 9 preset: bisa kapan saja setelah tahap 1
```

Urutan yang disarankan: 0, 1, 2, 3, 4, 5, 8, 6, 7, 9. Tahap 2 dan 3 memberi hasil paling terasa
untuk pekerjaan harian (Reels, tiga kolom teks). Tahap 6 paling mahal dan paling berisiko, jadi
datang setelah fondasinya terbukti.

## Cara memastikan tiap tahap benar

- Tes ditulis dulu dan dilihat gagal, baru kodenya.
- `bun run check` tetap 0 galat dan 0 peringatan; rangkaian tes rutin tetap pada daftar kegagalan
  lama yang sudah diketahui.
- Dicek di 375, 768, dan 1440 px, terang dan gelap; `apps/web/DESIGN.md` diperbarui di commit yang
  sama.
- Untuk setiap perubahan yang menyentuh render: satu output uji bernama "UJI …" dirender di
  produksi, dibandingkan dengan pratinjaunya, lalu dihapus. Konten Anda tidak disentuh.
- Pekerjaan berat (build, tes, render uji) dijalankan dengan prioritas rendah.

## Nanti, kalau diminta

Di luar rencana ini, masing-masing bisa menjadi tahap sendiri: transisi antar klip, keyframe
(gerak elemen dari waktu ke waktu), filter dan koreksi warna, stiker dan teks beranimasi, kanvas
bersama untuk beberapa orang sekaligus. Setiap efek harus dibuat dua kali (pratinjau dan render)
dan menambah waktu render, jadi sebaiknya menunggu encode GPU lewat mesin render.

## Keputusan yang saya perlukan

1. **Classic White Reels (64% konten).** Tetap sebagai template tetap dengan seret terbatas
   (lebih aman, lebih cepat selesai), atau dibangun ulang sebagai desain layer supaya bebas penuh
   seperti Canva (lebih lama, dan hasil render harus dijaga sama persis dengan yang sekarang)?
   Saran saya: tetap dulu, lalu dinilai lagi setelah tahap 4 dipakai.
2. **Mana dulu setelah fondasi:** ketik di tempat (tahap 2) atau timeline (tahap 3)? Saran saya:
   ketik di tempat.
3. **Beberapa klip dalam satu Reels (tahap 6):** benar-benar dibutuhkan, atau belah dan buang
   bagian dari satu video sudah cukup? Yang kedua jauh lebih murah.
4. **Ponsel:** ikut penuh di tiap tahap (saran saya), atau desktop dulu supaya lebih cepat?
