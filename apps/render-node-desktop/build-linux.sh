#!/usr/bin/env bash
# Builds the Mokusocial Render .deb on Ubuntu/Debian: what .github/workflows/render-node.yml does on
# CI. Needs Bun, Rust and the packages below; see README.md.
#   bash apps/render-node-desktop/build-linux.sh
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
desktop="$root/apps/render-node-desktop"
bin="$desktop/src-tauri/binaries"
triple="x86_64-unknown-linux-gnu"
ffmpeg_url="https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-n8.1-latest-linux64-gpl-8.1.tar.xz"

for tool in bun cargo curl; do
  command -v "$tool" >/dev/null || { echo "$tool tidak ditemukan (lihat README.md), lalu buka terminal baru."; exit 1; }
done
missing=""
for package in build-essential libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf; do
  dpkg -s "$package" >/dev/null 2>&1 || missing="$missing $package"
done
[ -z "$missing" ] || { echo "Pasang dulu: sudo apt install$missing"; exit 1; }

echo "1/4 Render node (satu program)"
mkdir -p "$bin"
node="$bin/mokusocial-render-node-$triple"
bun build --compile --target=bun-linux-x64 "$root/apps/render-node/src/main.ts" --outfile "$node"

echo "2/4 ffmpeg 8.1 (BtbN GPL: libx264 + libass)"
ffmpeg="$bin/mokusocial-ffmpeg-$triple"
if [ ! -x "$ffmpeg" ]; then
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL "$ffmpeg_url" | tar -xJ -C "$tmp"
  cp "$(find "$tmp" -type f -name ffmpeg -print -quit)" "$ffmpeg"
  chmod +x "$ffmpeg"
fi

echo "3/4 Cek"
"$node" --version
"$ffmpeg" -hide_banner -version | sed -n 1p
"$ffmpeg" -hide_banner -encoders | grep libx264 >/dev/null || { echo "ffmpeg ini tidak punya libx264."; exit 1; }

echo "4/4 Aplikasi + .deb (build pertama 10-20 menit)"
(cd "$desktop" && bunx @tauri-apps/cli@2 build --bundles deb)

ls -1 "$desktop"/src-tauri/target/release/bundle/deb/*.deb
