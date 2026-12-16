# Ngomten public page

A small static site (Indonesian with an English switch; `?lang=en` opens it in English) for the open
source release: the home page `index.html` (with the Arah section: vision, mission, work in progress,
bottlenecks; update its date when it changes) and the step-by-step guide `panduan/index.html`
(install + daily use, "Sudah" marks kept in localStorage). Both share `site.css` and `site.js`
(language, light/dark switch kept in localStorage `ngomten-theme`, copy buttons), served from
`assets/` with a hash in the URL. Logo files come from `docs/brand/`, fonts from `apps/web/static/fonts/`;
`scripts/site/build-ngomten.sh <out-dir>` puts everything into one folder.

It lives at <https://ngomten.bagas.directory/>: Caddy serves `/var/www/ngomten` there (its own
`ngomten.bagas.directory` block). The old address `https://mokusocial.mokultur.com/ngomten/…`
redirects there. To update it on the server:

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
