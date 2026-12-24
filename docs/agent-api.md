# Ngomten API untuk agen otomatis

Dipakai agen seperti OpenBot untuk menjalankan alur kerja tanpa browser: ambil link, rapikan
judul/kategori/sumber/caption, render, lalu catat unduhan. Semua contoh memakai:

```bash
export MOKU=https://mokusocial.mokultur.com/api
export TOKEN=ngt_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

## Token

Dibuat oleh admin workspace di **Token API** (`/api-tokens`), ditampilkan sekali. Kirim sebagai
`Authorization: Bearer $TOKEN`. Token hanya berlaku di workspace tempat ia dibuat, bertindak
sebagai admin yang membuatnya, dan dibatasi izinnya:

| Izin | Untuk |
| --- | --- |
| `content:read` | Semua `GET` |
| `content:write` | Buat, ubah, kurasi, catat unduhan, job caption |
| `render` | Mulai render |
| `delete` | Pindahkan ke Tempat sampah (mati kecuali dipilih) |
| `publish` | Publikasikan / tandai diposting (mati kecuali dipilih) |

Token tidak bisa memanggil pengaturan, anggota, akun sosial, atau token lain (`403 TokenNotAllowed`).
Izin kurang → `403 MissingScope`. Token dicabut → `401 InvalidToken`. Setiap permintaan yang
mengubah sesuatu tercatat di `audit_logs` (`api.request` + nama token); perubahan konten juga
tercatat di Riwayat aktivitas konten dengan nilai sebelum/sesudah dan `actor.tokenName`.

## Status alur kerja

`GET /api/content/:id` → `content.pipelineStage`:
`ingesting → awaiting_caption → caption_ready → curated → rendered → downloaded → published`,
atau `failed` dengan `failureReason` (`ingest_failed | processing_failed | caption_failed |
render_failed`) dan `failureMessage`. `content.title` bisa `null` (belum bernama);
`content.displayTitle` selalu berisi nama untuk ditampilkan.

## Endpoint

### Daftar dan pencarian
```bash
curl -H "Authorization: Bearer $TOKEN" "$MOKU/content?limit=50&pipelineStage=caption_ready"
curl -H "Authorization: Bearer $TOKEN" "$MOKU/content?downloaded=false"
curl -H "Authorization: Bearer $TOKEN" "$MOKU/content?sourceKey=x:1890123456789012345"
curl -H "Authorization: Bearer $TOKEN" "$MOKU/content?source=https://x.com/akun/status/1890123456789012345"
curl -H "Authorization: Bearer $TOKEN" "$MOKU/content?cursor=<nextCursor>"   # halaman stabil berikutnya
```
`limit` 1–50 (default 24, lebih besar diturunkan ke 50 → `maxLimit`). `offset` berfungsi dengan
atau tanpa `limit`. `q` mencari judul, konteks, source key, id post, dan link. `?trash=1` = Tempat sampah.

### Per hari dan status unduhan
```bash
# Yang dibuat hari ini (hari WIB)
curl -H "Authorization: Bearer $TOKEN" "$MOKU/content?date=today"
# Sudah dirender tapi belum diunduh (dan belum diposting): antrean untuk diambil
curl -H "Authorization: Bearer $TOKEN" "$MOKU/content?downloaded=ready"
# Dirender hari ini dan belum diunduh
curl -H "Authorization: Bearer $TOKEN" "$MOKU/content?date=today&dateBy=rendered&downloaded=ready"
# Diunduh antara 1 dan 5 Nov
curl -H "Authorization: Bearer $TOKEN" "$MOKU/content?from=2026-11-01&to=2026-11-05&dateBy=downloaded"
# Sudah diunduh, tapi desainnya diubah / dirender ulang sesudahnya
curl -H "Authorization: Bearer $TOKEN" "$MOKU/content?downloaded=stale"
```
`date`: `today | yesterday | 7d | 30d | YYYY-MM-DD`, atau `from` / `to` (YYYY-MM-DD, salah satu
boleh kosong). Hari dihitung dalam WIB. `dateBy`: `created` (default), `rendered` (render selesai),
`downloaded`. Nilai tanggal yang salah → `400`. `downloaded`: `true | false | ready | stale`.
Jawaban menyertakan `filters: { date: { from, to, by, timeZone }, downloaded }`.

### Sudah dipublikasikan dan Arsip
```bash
# Sudah tayang di mana pun (juga yang ditandai manual), termasuk yang di Arsip
curl -H "Authorization: Bearer $TOKEN" "$MOKU/content?posted=yes"
# Arsip saja; archived=all untuk keduanya
curl -H "Authorization: Bearer $TOKEN" "$MOKU/content?archived=only"
# Arsipkan, atau keluarkan lagi dengan "archived": false
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"ids":["cnt_1"],"archived":true}' "$MOKU/content/archive"
```
`posted`: `yes | scheduled | no`. Konten di Arsip (`archivedAt` terisi) tidak ikut di daftar biasa,
kecuali saat dicari (`q`), dicek duplikatnya (`sourceKey` / `source`), atau dengan `posted=yes`,
`files=purged`, dan `pipelineStage=published`. Setelan **Setelah tayang** di Akun publikasi
bisa mengarsipkan dan menghapus hasil render serta video sumber otomatis sesudah post Instagram
atau Facebook tayang.

### Buat konten dari link
```bash
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"sourceUrl":"https://x.com/akun/status/1890123456789012345","contentType":"reupload","origin":"resmi"}' \
  "$MOKU/content"
```
`201` dengan `content`. Sumber yang sudah ada → `409 {"error":"Duplicate","contentId":…,"inTrash":…}`.
`contentType`: `news | reupload | fan`. `origin`: `resmi | fan_made | ai_generated | tidak_jelas`.

### Banyak link sekaligus (maks. 100)
```bash
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"urls":["https://x.com/a/status/1","https://x.com/b/status/2"],"contentType":"reupload"}' \
  "$MOKU/content/batch"
```
→ `{ created: [{url, contentId}], duplicates: [{url, contentId, inTrash, sameBatch}], failed: [{url, error}] }`.

### Ubah konten
```bash
curl -X PATCH -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"title":"Nama manual","contentType":"reupload","origin":"resmi","workIdentity":{"title":"Frieren","entityType":"anime"}}' \
  "$MOKU/content/$ID"
```
`title` berupa teks mengunci nama; `"title": null` membuat nama mengikuti headline lagi.
`workIdentity.entityType` (Jenis karya): `anime`, `film`, `series`, `music`, `game`, `person`, `event`, atau `general`.
Daftar konten bisa disaring per jenis: `GET /api/content?work=music` (Identitas yang menentukan; tanpa Identitas, jenis yang
ditebak saat caption dibuat). Saat sebuah pilihan caption dipakai, badge kedua desain mengikuti jenisnya (Music, Game, Series)
selama kategorinya masih bawaan, dan jenis tebakan diingat (metadata `entity_type` sumber `detected`, bukan fakta). Contoh yang
disetujui ("Tandai contoh bagus") ikut menyimpan jenisnya, sehingga caption musik meniru contoh musik lebih dulu.
Hanya `anime` dan `film` yang membawa blok data karya (Anime/Film, Studio, Genre/Status, Release) di caption; jenis lain
ditulis sebagai kabar (pembuka inti kabar, fakta, penutup hangat, ajakan) tanpa blok itu, dan badge kedua desain
mengikuti jenisnya (Anime, Film, Series, Music, Game). Tanpa Identitas, jenisnya ditebak dari judul dan teks sumber
(konser/tur → music, PS5/Steam → game, …) untuk prompt saja; hasilnya tercatat di `generationMetadata.workKind`
(`{ id, source: "identity" | "detected" }`). Preset per jenis (cara menulis, hashtag pengisi) diubah di Profil caption
atau `PUT /api/caption-rules` dengan `{"kinds":{"music":{"guidance":"…","hashtags":["#jpop"]}}}`.
Baris `Anime/Film:` hanya ditulis bila judul karyanya diketahui dari Identitas, referensi, pencarian, atau teks
sumber; nama konten sendiri (headline, nama template) tidak pernah dipakai sebagai judul karya. Nomor edisi yang
disebut di body (`#36`, `#C-56`) bukan hashtag: hashtag harus punya huruf dan minimal dua karakter.

Judul dan caption dari konten yang sudah dirender di workspace itu juga jadi contoh gaya untuk draft
berikutnya (Profil caption → Belajar dari hasil editan, bawaannya menyala). Bila AI menebalkan sebagian
judul, `structuredContent.headlineMarked` memuat judul yang sama dengan tanda `**…**` untuk desain;
`headline` selalu teks polos.

### Sisipan gambar di Reels Card
Reels Card (`layoutStyle` `reels-card`) bisa menampilkan foto di atas video pada detik tertentu:
`config.inserts`, paling banyak 10, digambar berurutan (yang belakangan di atas), di atas logo dan di bawah kartu.
```bash
curl -X PATCH -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"config":{"inserts":[{"id":"ins_poster","assetId":"ast_upload_…","start":2,"duration":3,"x":180,"y":520,"width":720,"height":null,"radius":32,"shadow":true,"fade":true}]}}' \
  "$MOKU/outputs/$OUTPUT_ID"
```
`assetId` harus gambar milik konten ini (lihat `GET /api/content/$ID`, daftar `assets`; unggah lewat `POST /api/content/$ID/assets`).
`duration: null` berarti sampai akhir video; `height: null` mengikuti rasio gambar (angka = dipotong cover, dengan `focusX`/`focusY`
0–100 sebagai titik fokus potongan, bawaan 50/50). `fade` memudar saat muncul/hilang, `slide: true` masuk dari bawah (60 px selama
0,35 detik). Satuan piksel ekspor 1080 × 1920.

### Cari gambar di web
```bash
# Gambar untuk sebuah halaman. Tanpa "query", AI menyusun kata kuncinya dari title/subtitle halaman dan isi konten.
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"query":"Batman #134 2023 Bruce Wayne loses hand comic panel"}' "$MOKU/content/$ID/image-search"
# → { query, byAI, images: [{ id, url, description, pageUrl, pageTitle, site }] }
# Ambil satu gambar ke konten (server mengunduhnya; maksimal 20 MB; JPG, PNG, atau WebP)
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"url":"https://…/gambar.jpg","pageUrl":"https://…/artikel","title":"Judul halaman"}' "$MOKU/content/$ID/assets/web"
# → 201 { asset, reused }. Pasang di halaman: PATCH /api/slides/:slideId {"content":{…,"image":"<asset.id>"}}
```
`description` adalah apa yang dilihat AI mesin pencari di gambar itu. Situs yang menolak unduhan otomatis dijawab 422
dengan pesan; Ngomten tidak menyamar sebagai browser. Begitu gambar dari web dipakai di sebuah halaman, caption
aktif mendapat baris `Sumber gambar: <situs>` sebagai baris Hak cipta terakhir (jawaban PATCH slide membawa `caption`
bila baris itu berubah). Baris itu mengikuti gambar yang dipakai; setelah diubah atau dihapus manual, ia dibiarkan
sampai gambar web lain dipakai. Batas: 60 pencarian dan 120 pengambilan gambar per jam per orang.

### Potong video di Reels Card
`config.mediaTrimStart` (detik, default 0) dan `config.mediaTrimEnd` (detik, atau `null` = sampai akhir) memilih bagian video
yang dipakai; hasil render = bagian itu saja (paling pendek 0,5 detik). Detik kartu (`cardStartSeconds`) dan sisipan tetap
detik video aslinya, jadi memotong tidak menggeser apa pun.
```bash
curl -X PATCH -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"config":{"mediaTrimStart":2,"mediaTrimEnd":9.5}}' "$MOKU/outputs/$OUTPUT_ID"
```

### Waktu logo di Reels Card
Logo di atas video tampil sepanjang reel kecuali diberi waktu: `config.logoStartSeconds` (detik video, default 0),
`config.logoDurationSeconds` (detik, atau `null` = sampai akhir), `config.logoFade` (muncul/hilang memudar 0,35 detik).
```bash
curl -X PATCH -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"config":{"logoStartSeconds":0,"logoDurationSeconds":3,"logoFade":true}}' "$MOKU/outputs/$OUTPUT_ID"
```

### Gelombang suara sebuah video
`GET /api/content/$ID/assets/$ASSET_ID/waveform` → `{ version: 1, step: 0.05, duration, peaks: number[] }` (0–1 per 50 ms; kosong
untuk video tanpa suara). Dihitung sekali lalu disimpan; dipakai timeline editor.

### Ubah teks output (headline, kategori, sumber, tagline)
```bash
curl -X PATCH -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"headline":"Nami **Cemburu** di Adegan Ini?","category":"ANIME","source":"© Eiichiro Oda/Shueisha, Toei Animation","taglineCopy":"KNOW YOUR CULTURE"}' \
  "$MOKU/content/$ID/outputs/$OUTPUT_ID"
```
`**kata**` = tebal di desain. Nama konten mengikuti headline output pertama (tanpa `**`) kecuali
dikunci. Output yang sudah dirender kembali ke `ready`. Untuk carousel, teks halaman diubah lewat
`PATCH /api/slides/:slideId`.

### Caption
```bash
# Buat 3 pilihan (antre di worker). mode: berita | informatif | referensi
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"mode":"berita","context":"Anime: Frieren\nSeason 2 tayang Januari 2027."}' "$MOKU/content/$ID/caption-jobs"
# Pantau sampai status "ready"
curl -H "Authorization: Bearer $TOKEN" "$MOKU/content/$ID/caption-jobs/$JOB_ID"
# Pakai pilihan ke-n (mulai 1)
curl -X POST -H "Authorization: Bearer $TOKEN" "$MOKU/content/$ID/caption-jobs/$JOB_ID/options/1/apply"
# Pilihan ke-n dari job terbaru yang punya pilihan (termasuk caption pertama otomatis)
curl -X POST -H "Authorization: Bearer $TOKEN" "$MOKU/content/$ID/caption-options/2/apply"
# Ubah per bagian → versi baru (versi lama tetap ada)
curl -X PATCH -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"hook":"Pembuka baru.","hashtags":["#anime","#onepiece"]}' "$MOKU/content/$ID/captions/$CAPTION_ID"
```
Bagian: `headline, hook, body, metadata {title, studio, genreStatus, release}, engagement,
copyright [], hashtags [], disclaimer`. Caption terbaru = caption aktif.

**Mode caption** (`mode`, opsional): `berita` (kabar singkat, informatif), `informatif` (menjelaskan
apa yang terjadi, santai dan singkat), `referensi` (caption mengikuti isi, nada, dan panjang
`context`). Mode membawa gaya bawaannya; `style {tones, length, notes}` dan `editorialPrimary`
yang ikut dikirim menggantikannya. Tanpa `mode` dan `style`, caption ditulis dengan gaya profil.
Caption pertama (saat konten dibuat) memakai `referensi` bila `context` diisi; bila kosong, gaya
tersimpan workspace, lalu mode tipe kontennya (`berita` untuk `news`, `informatif` untuk lainnya).

**Referensi menyebut karyanya** (`context`, atau teks post yang diimpor): baris berlabel seperti
`Anime: Frieren`, `Film: …`, `Serial: …`, `Game: …`, `Lagu: …`, `Tokoh: …`, `Event: …` disimpan
sebagai Identitas bila belum diisi (judulnya dicari faktanya, jenisnya mengatur cara caption
ditulis dan badge desain). `Tipe: berita | reupload | fan` mengatur tipe konten untuk caption itu.
Judul berkutip di samping kata jenisnya (`Anime "Bocchi The Rock"`) hanya dipakai sebagai petunjuk
pencarian fakta, tidak disimpan.

### Tandai final
```bash
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{}' "$MOKU/content/$ID/curate"
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"curated":false}' "$MOKU/content/$ID/curate"
```

### Render
```bash
curl -X POST -H "Authorization: Bearer $TOKEN" "$MOKU/content/$ID/outputs/$OUTPUT_ID/render"
curl -H "Authorization: Bearer $TOKEN" "$MOKU/content/$ID/outputs/$OUTPUT_ID"   # status, render, download
```
Pantau sampai `output.status` = `rendered` (atau `failed`). Saat `rendered`, `download.href`
menunjuk ke file render aktif.

Membatalkan render video yang sedang berjalan atau masih antre (izin `render`):
```bash
curl -X DELETE -H "Authorization: Bearer $TOKEN" "$MOKU/outputs/$OUTPUT_ID/render"
# → { "cancelled": "running" | "queued" | "none", "status": "ready" }
```
Render yang sedang di-encode berhenti dalam beberapa detik; output kembali ke `ready` dan desainnya
tidak berubah.

### Duplikat output
```bash
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{}' "$MOKU/outputs/$OUTPUT_ID/duplicate"
# Ke ukuran lain, untuk desain yang dirender di dua ukuran (Kutipan + Gambar Reel, Ranking List)
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"ratio":"4:5"}' "$MOKU/outputs/$OUTPUT_ID/duplicate"
```
Salinan berisi desain, teks, dan halaman yang sama, belum dirender, di konten yang sama.

### Unduh dan catat unduhan
```bash
# Mengunduh lewat link ini otomatis tercatat (channel api)
curl -L -H "Authorization: Bearer $TOKEN" -o video.mp4 "$MOKU/outputs/$OUTPUT_ID/download"
curl -L -H "Authorization: Bearer $TOKEN" -o cover.jpg "$MOKU/outputs/$OUTPUT_ID/download?part=cover"
# Catat unduhan yang dilakukan di luar (mis. file diambil lewat share sheet), dengan catatan
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"outputId":"'$OUTPUT_ID'","channel":"share","note":"diposting manual ke IG @mokultur"}' "$MOKU/content/$ID/downloads"
curl -X PATCH -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"note":"tayang di TikTok juga"}' "$MOKU/content/$ID/downloads/$DOWNLOAD_ID"
```
`GET /api/content/:id` → `downloads[]` dengan `freshness`: `current`, `edited` (desain diubah
sesudah diunduh), `rerendered` (sudah dirender ulang).

### Tandai sudah di-download (tanpa men-download)
Untuk hasil render yang sudah diambil sebelum unduhan dicatat (7 Nov 2026) atau di luar
Ngomten. Tiap output yang dirender dapat satu unduhan `channel: "manual"`; konten yang sudah
diunduh atau belum dirender dilewati (`skipped` dengan alasannya).
```bash
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"ids":["cnt_1","cnt_2"],"note":"diunduh sebelum 7 Nov"}' "$MOKU/content/downloads/mark"
# Semua yang cocok dengan saringan daftar (maks. 1000; "more": true kalau masih ada sisa)
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"query":"downloaded=ready&to=2026-11-06"}' "$MOKU/content/downloads/mark"
# Batalkan: hapus tanda manual (unduhan sungguhan tidak ikut terhapus)
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"downloadIds":["dl_…"]}' "$MOKU/content/downloads/unmark"
```
`mark` → `{ marked: [{contentId, downloadIds}], skipped: [{contentId, reason}], downloadIds, more }`.
`unmark` menerima `downloadIds` atau `ids` (semua tanda manual di konten itu) → `{ removed, contentIds }`.

### Aksi massal (maks. 100)
```bash
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"ids":["cnt_1","cnt_2"],"action":"render","params":{"outputType":"video"}}' "$MOKU/content/bulk"
```
`action`: `render` (izin render), `set-category` (`params.category`), `set-type`
(`params.contentType`), `apply-caption-option` (`params.option`, default 1).

### Hapus dan pulihkan
```bash
curl -X DELETE -H "Authorization: Bearer $TOKEN" "$MOKU/content/$ID"            # izin delete → Tempat sampah
curl -X DELETE -H "Authorization: Bearer $TOKEN" "$MOKU/content/$ID?force=1"    # walau sudah diunduh/diposting
curl -X POST -H "Authorization: Bearer $TOKEN" "$MOKU/content/$ID/restore"
```
Konten yang sudah diunduh atau diposting ditolak tanpa `force=1` (`409 ContentInUse`). Tempat
sampah dikosongkan otomatis setelah 30 hari. `?hard=1` (hapus permanen) hanya untuk admin workspace.

### Riwayat dan Urungkan
```bash
curl -H "Authorization: Bearer $TOKEN" "$MOKU/content/$ID"          # auditLogs[] + activity.undone
curl -X POST -H "Authorization: Bearer $TOKEN" "$MOKU/content/$ID/activity/$AUDIT_ID/undo"
curl -X POST -H "Authorization: Bearer $TOKEN" "$MOKU/content/$ID/activity/$AUDIT_ID/undo?force=1"
```
Entri dengan `details.before` / `details.after` / `details.actor` (`{ type: "agent", tokenName }`
atau `{ type: "user" }`). Bisa diurungkan: `output.fields_changed`, `slide.fields_changed`,
`caption.text_changed`, `caption.edited`, `caption.option_applied`, `content.renamed`,
`content.type_changed`, `content.origin_changed`, `content.curated`, `content.uncurated`,
`content.deleted`. Nilai yang sudah diubah lagi sejak itu → `409` (pakai `force=1` untuk tetap
mengembalikan). Unduhan dan render adalah fakta, tidak diurungkan.
