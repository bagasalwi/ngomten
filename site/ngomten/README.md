# Ngomten public page

One static page (Indonesian with an English switch; `?lang=en` opens it in English) for the open
source release. Logo files come from `docs/brand/`, fonts from `apps/web/static/fonts/`;
`scripts/site/build-ngomten.sh <out-dir>` puts everything into one folder.

It lives at <https://mokusocial.mokultur.com/ngomten/> until Ngomten has its own domain: Caddy
serves `/var/www/ngomten` there (`handle_path /ngomten/*` in the `mokusocial.mokultur.com` block),
in front of the Ngomten app. To update it on the server:

```bash
scripts/site/build-ngomten.sh /tmp/ngomten-site
sudo rsync -a --delete /tmp/ngomten-site/ /var/www/ngomten/
```

All links inside the page are relative, so the same folder also works at the root of a domain.

## Screenshots

`shots/` holds the app screenshots (light and dark, 1200 and 2400 wide, WebP). They come from a
demo instance with its own database (seeded with `db:seed`, the workspace renamed "Ngomten Demo",
sample photos from Unsplash via Lorem Picsum, captions written by hand), taken with Playwright at
1440 × 900 and a device scale of 2. Never take them from a real workspace.
The build script adds `?v=<hash of the file>` to every screenshot URL, so a retaken shot gets a
new URL past the CDN cache (Cloudflare keeps images for a week).
