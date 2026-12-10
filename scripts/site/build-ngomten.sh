#!/usr/bin/env bash
# Assembles the Ngomten public page (site/ngomten/index.html) with its logo files, screenshots and fonts into one
# folder that any static web server can serve, at the root of a domain or under a path.
#
#   scripts/site/build-ngomten.sh <out-dir>
#
# On the Ngomten server the page is served by Caddy at https://mokusocial.mokultur.com/ngomten/
# from /var/www/ngomten (see site/ngomten/README.md):
#   scripts/site/build-ngomten.sh /tmp/ngomten-site && sudo rsync -a --delete /tmp/ngomten-site/ /var/www/ngomten/
set -euo pipefail
root="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
out="${1:?usage: build-ngomten.sh <out-dir>}"
mkdir -p "$out/assets/brand" "$out/assets/fonts" "$out/assets/shots"
cp "$root/site/ngomten/index.html" "$out/"
for f in ngomten-logo.svg ngomten-logo-dark.svg ngomten-mark.svg ngomten-mark-dark.svg ngomten-icon.svg \
  ngomten-icon-180.png favicon-32.png ngomten-social.png; do
  cp "$root/docs/brand/$f" "$out/assets/brand/"
done
# App screenshots from a demo instance (site/ngomten/README.md says how they are made).
cp "$root"/site/ngomten/shots/*.webp "$out/assets/shots/"
# Each screenshot URL carries a hash of its file: Cloudflare keeps images for a week, so a
# retaken shot needs a new URL to show up.
for f in "$out"/assets/shots/*.webp; do
  name="$(basename "$f")"
  hash="$(sha256sum "$f" | cut -c1-10)"
  sed -i "s#assets/shots/${name}#assets/shots/${name}?v=${hash}#g" "$out/index.html"
done
cp "$root/apps/web/static/fonts/InterVariable.woff2" "$out/assets/fonts/inter.woff2"
cp "$root/apps/web/static/fonts/Inter-LICENSE.txt" "$out/assets/fonts/"
cp "$root/apps/web/static/fonts/google/s/newsreader/v26/cY9CfjOCX1hbuyalUrK439vCjohC.woff2" "$out/assets/fonts/newsreader-italic.woff2"
cp "$root/apps/web/static/fonts/google/Newsreader-OFL.txt" "$out/assets/fonts/"
chmod -R a+rX "$out"
echo "built $(find "$out" -type f | wc -l) files in $out"
