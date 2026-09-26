#!/usr/bin/env bash
set -euo pipefail

version=2026.08.19
checksum=58162f9bfdc27458ea47bfcb311cf47028f17d8154a8bf7d689861d46399230a
repo_root=$(cd "$(dirname "$0")/.." && pwd)
target_dir="$repo_root/.tools"
target="$target_dir/yt-dlp-$version"
download="$target.download"

mkdir -p "$target_dir"
if [[ -f "$target" ]] && printf '%s  %s\n' "$checksum" "$target" | sha256sum --check --status; then
  printf 'yt-dlp %s already installed\n' "$version"
  exit 0
fi

curl --fail --silent --show-error --location \
  "https://github.com/yt-dlp/yt-dlp/releases/download/$version/yt-dlp_linux" \
  --output "$download"
printf '%s  %s\n' "$checksum" "$download" | sha256sum --check
chmod 755 "$download"
mv "$download" "$target"
"$target" --version
