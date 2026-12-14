# Ngomten for Android

Native Android client for Ngomten: Kotlin + Jetpack Compose (Material 3), in the paper-ink look of
the web app. Rendering stays on the server; the app signs in to an Ngomten server and works with
its JSON API (`apps/web/src/routes/api`), the same way the browser does (session cookie).

Mockup: the "Ngomten Android" design canvas (15 screens), linked from the project notes.

## Open and run

1. Android Studio (Ladybug or newer) → **Open** → this folder (`apps/android`).
2. Let it sync (it downloads Gradle 8.11.1 and the dependencies the first time).
3. Run the `app` configuration on a phone (USB debugging) or an emulator.

From a terminal (JDK 17, Android SDK 35):

```bash
./gradlew :app:assembleDebug        # → app/build/outputs/apk/debug/app-debug.apk
./gradlew :app:installDebug         # onto a connected phone
```

Signing: every build (debug too) is signed with one key outside the repository,
`~/.ngomten-android/keystore.properties` (storeFile, storePassword, keyAlias, keyPassword) or
`NGOMTEN_SIGNING=<file>`, so new versions install over old ones. Keep a backup of that key: without
it, installed apps can only be updated after uninstalling. Without the file, Gradle's debug key is used.

## Rendering

Renders always run on the server (or a render node): the templates are drawn with Chromium and
encoded with ffmpeg/libass, which a phone cannot run the same way. The app starts a render
(`POST /api/outputs/:id/render`), follows its progress, cancels it (`DELETE …/render`), and
downloads the result (`GET /api/outputs/:id/download`, recorded as a download). Image designs need
`IMAGE_RENDER_EXECUTOR=server`; otherwise the app says to render them on the web.

Android 10 (API 29) or newer: saving to the gallery goes through MediaStore without storage permissions.

## Server

The sign-in screen asks for the server address (default `mokusocial.mokultur.com`, from
`BuildConfig.DEFAULT_SERVER`), so self-hosted installs work too. HTTPS only, except `10.0.2.2`
(the emulator's view of your computer) and `localhost` for local development.

The app needs three server additions: `GET /api/me` (who is signed in, the active workspace and the user's workspaces),
`GET /api/content/new-options` (template choices per format) and `previews` on caption runs (each option as text),
added for it in `apps/web` (`routes/api/me`, `routes/api/content/new-options`, `lib/server/caption-generations.ts`).

## What is in it (stages 1–6)

| Screen | State |
| --- | --- |
| Masuk | **Pindai kode QR** from the web's Aplikasi Android → Masuk di aplikasi (`ngomten://masuk?server=…&code=…`, a one-time code for 2 minutes): the server (self-hosted too) and an automatic sign-in. Email + password stays as a second way on the known server, with the two-step code; accounts that must secure themselves first go to the web page |
| Dashboard | Workspace switcher, Perlu dicek (rendered not downloaded, without caption), Sedang diproses, Konten terbaru |
| Konten | List with Semua / Reels / Carousel / Gambar and **Belum diunduh**, pull to refresh, endless paging |
| Detail konten | **Identitas** (jenis, judul, season; PATCH /api/content/:id). **Caption**: **Edit** by parts (Judul, Pembuka, Isi, Ajakan, Hashtag → a new version), the active one with Salin, **Buat caption** (Berita / Informatif / Ikuti referensi + Referensi → three options written on the server, progress, pick one; an open run comes back when the page reopens); per design: **Render / Render ulang / Batalkan** (the server renders), live progress, **Simpan ke galeri** (video → Movies/Ngomten, carousel pages → Pictures/Ngomten, in the background with a notification; the server records the download), last download with whether it is still current; editing opens the web page |
| Buat konten | Mulai dari **Link**, **File** (up to 10 photos/videos, uploaded in pieces by a background job with a notification; also from Bagikan → Ngomten in the gallery) **Teks** or **Template** (a design alone, single image or carousel); **Buat juga**: Reels / Carousel / Gambar tunggal with the workspace's templates (GET /api/content/new-options); Jenis sumber; **Identitas karya**; Referensi |
| Editor | The web editor (`/content/<id>?output=<id>`) inside the app (WebView), signed in with the app's session: every template and tool, preview the same as the render. Its back arrow (or any page outside the content) closes it and Detail refreshes; file pickers work; its download links save to the gallery; links to other sites open the browser. User agent ends with `NgomtenAndroid/<version>` |
| Draft, Lainnya | Account, sign out, the web pages the app does not have yet, and **Pengaturan aplikasi**: Tampilan (Ikuti sistem / Terang / Gelap), Notifikasi, Penyimpanan (file sementara), Tentang (versi, server, **Cek pembaruan** → the newest APK from the server through the system downloader) |

## Next stages

1. ~~Render from the app, save renders to the gallery~~ (stage 2, done).
2. Publikasikan sheet (Instagram / TikTok) and Tandai diposting.
3. ~~Caption: three choices, modes~~ and ~~Buat konten with templates, files and Referensi~~ (stage 3, done).
4. ~~Mulai dari template, Identitas karya, editing a caption by its parts, render notifications without push~~ (stage 4, done).
5. Draft sumber inbox.
6. Push through FCM (see below), replacing the 15-minute check.
7. ~~Editors~~ (stage 5: the web editor in the app). Native quick edits only if the in-app editor feels slow on phones.

## Notifications

Without a push service (now): a render started in the app is followed by a background job that
notifies the moment it ends (`RenderWatchWorker`), and every 15 minutes `RenderCheckWorker` looks for
renders finished elsewhere today and not downloaded (`?date=today&dateBy=rendered&downloaded=ready`).
Lainnya → Notifikasi turns both off.

With FCM (next): real push for everything the web already notifies (render, content ready, post
live, account). Setting it up needs a Firebase project, once:

1. https://console.firebase.google.com → **Add project** (name e.g. "Ngomten"; Google Analytics not needed).
2. **Add app → Android**, package name `com.ngomten.app` → download **google-services.json**.
3. Project settings → **Service accounts** → **Generate new private key** → a JSON file for the server
   (keep it secret: it may send push to every install).
4. Put both files on the server (not in git); the app reads the first at build time, the server
   sends with the second next to web push.

## Screenshots

`./gradlew :app:testDebugUnitTest` also renders every screen from sample data, light and dark, at
Pixel 7 size (Robolectric + Roborazzi, no emulator needed) into `app/build/screenshots/`
(`app/src/test/.../screens/ScreenShots.kt`). Each screen has a stateless `…Content` composable for
this (`HomeContent`, `ContentListContent`, `ContentDetailContent`, `CreateContent`, `MoreContent`).
Look at them after layout work; they are not compared automatically yet.

## Design

The app follows the web's DESIGN.md (paper and ink, Inter; Newsreader only for the dashboard greeting
and the sign-in title; status as a dot and a word) inside Material 3 structure: a navigation bar
with four places on phones and a rail on wide windows, "Buat konten" as the FAB of Dashboard and
Konten, sentence-case section headings, 48dp touch targets, predictive Back.

## Layout

```
app/src/main/java/com/ngomten/app/
  data/        API models, Retrofit interface, cookie store, server address, Session
  ui/theme/    paper-ink colours, Newsreader + Inter, shapes
  ui/nav/      routes and the bottom bar
  ui/…         one package per screen (screen + view model)
```

Fonts: Inter and Newsreader (SIL Open Font License, see `licenses/`).
