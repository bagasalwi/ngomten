# Mokusocial Desktop for Windows (native, GPU)

Status: plan, started 2026-11-05. Bagas chose a **standalone Windows desktop app** (web, worker,
database and rendering on one PC, no WSL) that uses the **AMD GPU** for video encode, video
filters, whisper transcription and the Chromium overlay renders.

One codebase: the Linux server keeps running from the same code. Every step below lands behind a
platform layer and is deployable to the server without changing its behaviour.

## Shape of the app

```
%LOCALAPPDATA%\Programs\Mokusocial\        installed by the NSIS installer (per user, no admin)
  Mokusocial.exe        launcher (bun --compile): supervises everything below, opens the window
  bun.exe               runtime for web + worker
  app\                  web build, worker, packages, production node_modules
%LOCALAPPDATA%\Mokusocial\                 data (kept on uninstall unless asked)
  tools\                downloaded on first run, pinned versions + SHA-256:
    mariadb\            portable MariaDB (no schema rewrite: drizzle mysql stays)
    ffmpeg\             BtbN win64 GPL build (AMF, Vulkan, libplacebo, libass)
    whisper\            whisper.cpp with Vulkan
    yt-dlp.exe
  db\  storage\  models\  cache\  logs\  .env (generated: secrets, ports)
```

- **Window:** Microsoft Edge in app mode (`msedge --app=http://127.0.0.1:<port>`). Edge ships
  with Windows 10/11, so nothing to download; it looks like a native window.
- **Chromium for renders:** the same Edge through Playwright (`channel: "msedge"`), with GPU
  (ANGLE D3D11) instead of `--disable-gpu`.
- **Supervision:** the launcher starts MariaDB, applies migrations, starts web and worker,
  restarts a crashed child, and kills the whole tree on exit (`taskkill /T`). No services.
- **Installer:** NSIS, built on the Linux server (`makensis`), so no Windows build machine.

## GPU (AMD)

| Work | GPU path | Fallback |
|---|---|---|
| Video encode | `h264_amf` (quality preset, QVBR mapped from CRF) | libx264 |
| Video decode | `-hwaccel d3d11va` | software |
| Filters (blur backdrop, scale, overlay) | Vulkan (`hwupload`, `scale_vulkan`, `gblur_vulkan`, `overlay_vulkan`), `hwdownload` before libass | current CPU graph, retried automatically |
| Transcription | whisper.cpp Vulkan (bigger models become practical) | CPU |
| Overlay/image renders | Edge headless with D3D11 | software GL |

The encoder is detected once at start (a one-frame test encode per candidate) and shown in
Pengaturan; `VIDEO_ENCODER=auto|amf|nvenc|qsv|x264` overrides it. The render node gets the same
detection, so a PC that is a render node encodes with its GPU too.

## Stages

1. **Cross-platform core** (no behaviour change on Linux)
   - One tool resolver for ffmpeg / ffprobe / yt-dlp / whisper / browser, and one data dir per OS.
   - No `nice`: lower priority with `os.setPriority` after spawn.
   - Process tree kill that works on Windows (`taskkill /T /F`), no console windows.
   - Graceful stop on SIGINT/SIGBREAK too; temp-dir removal that retries on EBUSY.
   - Windows-safe paths inside ffmpeg filters (`ass=`), Windows paths in `buildEncodeSpec`.
2. **Encoder layer + GPU encode**: one `videoEncoderArgs()` for the ~12 places that hard-code
   libx264; detection; AMF/NVENC/QSV; render node allowlist.
3. **Desktop launcher + installer**: first-run downloads, portable MariaDB, migrations, first
   admin account, Edge app window, NSIS installer, logs, update check.
4. **Edge renders with GPU** (image renderer, overlay capture, covers).
5. **whisper.cpp Vulkan** build for Windows + model picker (small / medium / large-v3-turbo).
6. **Vulkan filter graphs** for the reel templates, measured against CPU on the PC.
7. **Publishing on desktop**: embeddable Python for social-service; the Instagram/TikTok login
   opens a real Edge window instead of Steel.
8. **Import from the server**: bring a workspace (content, templates, brand, uploads) over.

## Testing

The server cannot run Windows, so each stage ends with a build Bagas runs on the PC and a
diagnostics page (`/desktop` → Diagnostik: tools found, versions, encoder test, GPU name, whisper
backend) whose report can be copied back.
