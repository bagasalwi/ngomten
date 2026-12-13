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

A release build needs a signing key (`keystore.properties`, not in git); set it up before the first
Play Store / sideload release.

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

The app needs `GET /api/me` (who is signed in, the active workspace and the user's workspaces),
added for it in `apps/web/src/routes/api/me/+server.ts`.

## What is in it (stages 1–2)

| Screen | State |
| --- | --- |
| Masuk | Server address, username/email + password, two-step code; accounts that must secure themselves first are sent to the web page |
| Dashboard | Workspace switcher, Perlu dicek (rendered not downloaded, without caption), Sedang diproses, Konten terbaru |
| Konten | List with Semua / Reels / Carousel / Gambar and **Belum diunduh**, pull to refresh, endless paging |
| Detail konten | Status, captions with copy; per design: **Render / Render ulang / Batalkan** (the server renders), live progress, **Simpan ke galeri** (video → Movies/Ngomten, carousel pages → Pictures/Ngomten, in the background with a notification; the server records the download), last download with whether it is still current; editing opens the web page |
| Buat konten | From a link, or from **Bagikan → Ngomten** in Instagram, TikTok, X or the browser |
| Draft, Lainnya | Account, sign out, and the web pages the app does not have yet |

## Next stages

1. ~~Render from the app, save renders to the gallery~~ (stage 2, done).
2. Publikasikan sheet (Instagram / TikTok) and Tandai diposting.
3. Caption: generate, three choices, modes.
4. Buat konten with templates, files from the phone (chunked upload in the background with WorkManager) and Referensi.
5. Draft sumber inbox.
6. Push notifications when a render finishes.
7. Editors (Reels, carousel) with Media3 preview.

## Layout

```
app/src/main/java/com/ngomten/app/
  data/        API models, Retrofit interface, cookie store, server address, Session
  ui/theme/    paper-ink colours, Newsreader + Inter, shapes
  ui/nav/      routes and the bottom bar
  ui/…         one package per screen (screen + view model)
```

Fonts: Inter and Newsreader (SIL Open Font License, see `licenses/`).
