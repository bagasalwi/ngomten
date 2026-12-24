#!/usr/bin/env bash
# Assembles the Ngomten public site (site/ngomten/index.html and panduan/) with its styles, logo files,
# screenshots and fonts into one
# folder that any static web server can serve, at the root of a domain or under a path.
#
#   scripts/site/build-ngomten.sh <out-dir>
#
# On the Ngomten server the page is served by Caddy at https://ngomten.bagas.directory/
# from /var/www/ngomten (see site/ngomten/README.md):
#   scripts/site/build-ngomten.sh /tmp/ngomten-site && sudo rsync -a --delete /tmp/ngomten-site/ /var/www/ngomten/
set -euo pipefail
root="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
out="${1:?usage: build-ngomten.sh <out-dir>}"
mkdir -p "$out/assets/brand" "$out/assets/fonts" "$out/assets/shots" "$out/panduan"
cp "$root/site/ngomten/index.html" "$out/"
cp "$root/site/ngomten/panduan/index.html" "$out/panduan/"
cp "$root/site/ngomten/site.css" "$root/site/ngomten/site.js" "$out/assets/"
pages=("$out/index.html" "$out/panduan/index.html")
for f in ngomten-logo.svg ngomten-logo-dark.svg ngomten-mark.svg ngomten-mark-dark.svg ngomten-icon.svg \
  ngomten-icon-180.png favicon-32.png ngomten-social.png; do
  cp "$root/docs/brand/$f" "$out/assets/brand/"
done
# The create-to-publish film of the home page (site/ngomten/alur, needs three.js from npm): a small player
# and the scene, which visitors only download when they come near the section.
film="$root/site/ngomten/alur"
(cd "$film" && bun install --frozen-lockfile --silent)
bun build "$film/player.js" --minify --format=iife --outfile="$out/assets/alur.js" >/dev/null
bun build "$film/scene.js" --minify --format=esm --outfile="$out/assets/alur-scene.js" >/dev/null
cp "$film/node_modules/three/LICENSE" "$out/assets/three-LICENSE.txt"
mkdir -p "$out/assets/alur" && cp "$film"/posters/*.webp "$out/assets/alur/"
# App screenshots from a demo instance (site/ngomten/README.md says how they are made).
cp "$root"/site/ngomten/shots/*.webp "$out/assets/shots/"
# Mokultur's own Reels covers and avatar for the "used by Mokultur" card. They show third-party stills,
# so they stay out of the public repository (scripts/public-repo/exclude-paths.txt); skipped when absent.
if [ -d "$root/site/ngomten/mokultur" ]; then
  mkdir -p "$out/assets/mokultur" && cp "$root"/site/ngomten/mokultur/*.webp "$out/assets/mokultur/"
fi
# Each screenshot URL carries a hash of its file: Cloudflare keeps images for a week, so a
# retaken shot needs a new URL to show up.
for f in "$out"/assets/shots/*.webp; do
  name="$(basename "$f")"
  hash="$(sha256sum "$f" | cut -c1-10)"
  sed -i "s#assets/shots/${name}#assets/shots/${name}?v=${hash}#g" "${pages[@]}"
done
for f in "$out"/assets/alur/*.webp; do
  name="$(basename "$f")"
  hash="$(sha256sum "$f" | cut -c1-10)"
  sed -i "s#assets/alur/${name}\"#assets/alur/${name}?v=${hash}\"#g" "${pages[@]}"
done
# The stylesheet and the scripts get the same treatment (assets are cached for a week).
for f in site.css site.js alur.js alur-scene.js; do
  hash="$(sha256sum "$out/assets/$f" | cut -c1-10)"
  sed -i "s#assets/${f}\"#assets/${f}?v=${hash}\"#g" "${pages[@]}"
done
# Inter without the scripts this site does not use: 69 KB instead of 344 (scripts/build-app-fonts.py).
cp "$root/apps/web/static/fonts/app/inter-latin-v1.woff2" "$out/assets/fonts/inter-latin.woff2"
cp "$root/apps/web/static/fonts/Inter-LICENSE.txt" "$out/assets/fonts/"
cp "$root/apps/web/static/fonts/google/s/newsreader/v26/cY9AfjOCX1hbuyalUrK4397yjA.woff2" "$out/assets/fonts/newsreader.woff2"
cp "$root/apps/web/static/fonts/google/Newsreader-OFL.txt" "$out/assets/fonts/"
chmod -R a+rX "$out"
echo "built $(find "$out" -type f | wc -l) files in $out"
