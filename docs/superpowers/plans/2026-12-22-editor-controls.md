# Rapikan kontrol editor (audit 12, 13, 14, 15, 26)

> Dipilih Bagas 22 Des 2026 ("Rapikan editor"). Dikerjakan native, satu review segar di akhir.

**Tujuan:** satu bentuk untuk ukuran, logo, footer, waktu, dan gaya judul di semua editor, supaya
kontrol yang sama bekerja sama di foto, Reels, dan desain builder.

**Tidak diubah:** kunci dan satuan yang disimpan (`config`, `styleOverrides`), hasil render, API, dan
aplikasi Android. Konten lama terbuka dan dirender persis seperti sebelumnya.

## Yang ditemukan di kode (22 Des)

- Audit 14 sebagian sudah jadi: Reels Card punya pilihan logo, footer, dan warna badge sejak 1 Des.
  Yang belum: unggah logo / gambar footer sendiri dan teks footer (hanya lewat brand kit).
- Audit 15 sebagian sudah jadi: `TimeWindowFields` dipakai kartu, logo, sisipan. Yang belum: format
  angka (detik polos di kolom, "0:12.3" di Fakta dan Cover, "Detik 2.5"), dan Potong video memakai Dari–Sampai.
- Tidak ada slider yang nilainya bisa diketik; foto memakai kolom px di Opsi lanjutan.
- Blok logo ditulis di lima tempat, footer di dua, gaya tersimpan hanya di judul Reels.

## Keputusan

| Bagian | Bentuk |
|---|---|
| Ukuran | `editor/SizeField`: label, angka yang bisa diketik dengan satuannya, slider. Angka diterapkan saat Enter atau pindah kolom, panah ↑ ↓ satu langkah, Esc batal, koma atau titik. Nilai di luar rentang dibawa ke batasnya |
| Satuan logo dan footer | Persen di semua editor; 100% = ukuran bawaan desain itu. Yang disimpan tetap px / skala lama |
| Logo | `editor/LogoField`: pilihan logo (termasuk Tanpa logo dan Unggah logo sendiri bila desainnya bisa), ukuran, posisi. Satu cara menyembunyikan logo: "Tanpa logo" |
| Footer | `editor/FooterField`: isi, teks, unggahan, ukuran, posisi |
| Waktu | `editor/TimeField`: "0:12,3"; menerima "12,3", "12.3", "1:05". Posisi ditulis `clockLabel`, lamanya "4,5 dtk" (`secondsLabel`). Potong video memakai kata Mulai–Selesai |
| Gaya tersimpan | Satu daftar per workspace untuk judul Reels, judul foto, dan teks desain builder. Rentang simpan diperluas (10–140 px); tiap editor membatasi ke rentangnya sendiri saat dipakai |
| Warna judul | Chip Hitam / Putih / Neon di depan juga di foto |

## Tugas

1. `playback-time` (`parseClock`, `clockInput`, `secondsLabel`), `number-text`, `text-styles` + tes unit.
2. `SizeField`, `TimeField` + tes browser; pasang di semua panel.
3. `LogoField`, `FooterField`; Reels Card dapat unggah logo, gambar, dan teks footer.
4. `TextStylesField` + store bersama; foto dan builder.
5. DESIGN.md, audit, suite, cek 375/768/1440 terang/gelap, review, deploy.

## Fokus review

- Konten lama yang nilainya di luar rentang slider tidak berubah hanya karena panel dibuka.
- Kolom yang difokus lalu ditinggal tanpa diubah tidak menulis apa pun (subtitle punya perseratus detik).
- Logo disembunyikan dengan cara lama (`logoVisible: false`) tampil sebagai "Tanpa logo" dan bisa kembali.
- Desain yang tidak membaca sebuah kunci tidak menawarkan kontrolnya.
- Keyboard ponsel: kolom bertanda minus tetap bisa diisi minus.
