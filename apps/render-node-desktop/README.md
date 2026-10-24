# Mokusocial Render (desktop)

A tray app for Windows and Linux that lets this computer encode Mokusocial's videos. The server
prepares every render (overlays, subtitles, cover) and offers only the ffmpeg encode — the same
command it would run — to an online render node; the node downloads the files it lacks (cached by
sha256), runs ffmpeg and uploads the MP4. Nobody claims a task in 20 s, or the node stops
reporting for 60 s: the server encodes it itself. See `apps/video-renderer/src/render-nodes.ts`.

- `../render-node/src/main.ts` — the node (Bun, compiled to one executable, the app's sidecar).
- `src-tauri/` — the tray app (Tauri 2): starts the node, restarts it, shows its status, passes
  "connect", "pause" and "resume" to it. Closing the window keeps it in the tray.
- `ui/index.html` — the window: status, pause, and the server address + token form.
- Built by `.github/workflows/render-node.yml` (Windows NSIS installer, Linux .deb and AppImage)
  with ffmpeg 8.1 GPL builds (BtbN) bundled next to the node as `mokusocial-ffmpeg` (the .deb
  installs sidecars in /usr/bin, where `ffmpeg` is the system's).

Use: Mokusocial → Mesin render (App Admin) → Tambah mesin → paste the address and token in the app.
Without the app: `bun apps/render-node/src/main.ts --connect <server> <token>` with ffmpeg on PATH.

## Build on a Windows PC (without CI)

1. Visual Studio Build Tools with C++ (PowerShell as admin):
   `winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"`
2. Rust and Bun: `winget install Rustlang.Rustup` and `winget install Oven-sh.Bun`, then open a new
   PowerShell. WebView2 is already part of Windows 10/11.
3. The code: GitHub → bagasalwi/mokusocial → branch `render-node` → Code → Download ZIP, extract.
4. In the extracted folder: `powershell -ExecutionPolicy Bypass -File apps\render-node-desktop\build-windows.ps1`
5. The installer: `apps\render-node-desktop\src-tauri\target\release\bundle\nsis\Mokusocial Render_1.0.0_x64-setup.exe`.

## Ubuntu (22.04 or newer)

Without the app (simplest; Ubuntu's ffmpeg has libx264 and libass):
`sudo apt install ffmpeg`, install Bun (`curl -fsSL https://bun.sh/install | bash`), then
`bun apps/render-node/src/main.ts --connect <server> <token>` once and `bun apps/render-node/src/main.ts`
afterwards (it keeps the address and token in ~/.config/mokusocial-render/config.json).

The tray app (.deb):
1. `sudo apt install build-essential curl libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf`
2. Rust: `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`; Bun as above; open a new terminal.
3. `bash apps/render-node-desktop/build-linux.sh`
4. `sudo apt install ./apps/render-node-desktop/src-tauri/target/release/bundle/deb/*.deb`, then open
   "Mokusocial Render" from the app menu.
