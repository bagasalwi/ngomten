---
target: create and edit content flow
total_score: 25
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 2
timestamp: 2026-11-30T03-46-25Z
slug: apps-web-src-routes-content
---
Method: dual-agent (A: a5103f4795a174fea · B: a1614b738c63aca7c)

# Critique: alur buat + edit konten (30 Nov 2026)

## Design Health Score — 25/40 (Acceptable)

| # | Heuristik | Skor | Masalah utama |
|---|---|---|---|
| 1 | Status sistem | 3 | "Tersimpan otomatis" dan badge tahap jelas; di HP tombol Download hilang sebelum render |
| 2 | Bahasa pengguna | 3 | Bocor Inggris: "source text", "Content gagal dibuat" (content/new/+page.svelte:208, 279) |
| 3 | Kendali | 3 | Undo/redo, Batal, Selesai ada; caption pertama dipilihkan AI |
| 4 | Konsistensi | 2 | Caption urutan ke-5 di rail desktop, tersembunyi di bar bawah HP |
| 5 | Pencegahan error | 3 | Link YouTube ditolak inline; tombol nonaktif menjelaskan alasannya |
| 6 | Kenali, bukan ingat | 2 | Caption tidak terlihat saat mendesain; 2 pilihan lain terlipat |
| 7 | Efisiensi | 2 | Tidak ada salin caption satu ketukan; "Mulai" tidak menempel |
| 8 | Minimalis | 3 | Tenang; menu Konten 12 item rata |
| 9 | Pemulihan error | 2 | Salin gagal tanpa pesan ([id]/+page.svelte:452, CaptionPanel.svelte:139) |
| 10 | Bantuan | 2 | Hint di hampir tiap kolom, tanpa daftar shortcut |

## Priority issues

- [P1] Salin caption jauh dari garis akhir. Hanya ada di tugas Caption (CaptionPanel.svelte:322) dan item ke-9 menu Konten ([id]/+page.svelte:725). Fix: strip caption tetap di inspector dengan Salin + Buka; "Salin caption" di samping Download; toast saat gagal. Command: /impeccable layout
- [P1] Caption pertama menyembunyikan 2 pilihan lain. Worker sudah menulis 3 dan memilih 1 (apps/worker/src/index.ts:469, 525); sisanya terlipat (CaptionPanel.svelte:334). Fix: preferensi workspace "Caption pertama: Tampilkan 3 pilihan / Pilih otomatis", pakai kartu "Pilih caption" yang sudah ada (CaptionPanel.svelte:279-303). Command: /impeccable shape
- [P2] "Mulai" tidak menempel di HP: berada ~1640px ke bawah pada layar 844px (content/new/+page.svelte:450). Fix: baris aksi sticky di bawah, "Buat juga" diringkas satu baris. Command: /impeccable adapt
- [P2] Menu Konten 12 item rata (sampai ~19 setelah render), "Render ulang" di antara navigasi ([id]/+page.svelte:704-729). Fix: tiga grup Buka / Output / Konten. Command: /impeccable distill
- [P2] HP: Caption tidak terlihat di bar bawah tanpa menggeser; 19 dari 32 kontrol editor di bawah 44px. Command: /impeccable adapt
- [P3] Rapikan: radius di luar skala (CaptionPanel.svelte:396-417), warna status beda dari DESIGN.md ([id]/+page.svelte:1176-1178), kontras 4.3:1 (#737373 di #f5f5f5), hint "tab Sumber" yang tidak ada (content/new/+page.svelte:368). Command: /impeccable polish

## Detector
CLI: 105 temuan advisory, 2 aturan (design-system-radius 47, design-system-color 58); sebagian besar warna adalah isi preview post (false positive). Browser headless: low-contrast, text-occlusion angka timeline, tanpa overlay yang terlihat pengguna.

## Belum diverifikasi
State memproses, render, download, publish; editor carousel dan gambar tunggal; dark mode; keyboard/screen reader nyata.
