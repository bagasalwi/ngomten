# Ngomten public page

A small static site (Indonesian with an English switch; `?lang=en` opens it in English) for the open
source release: the home page `index.html` (the create-to-publish film, the app's screens, features,
"Baru bulan ini" and the Arah section: vision, mission, work in progress, bottlenecks; update their dates
when they change) and the step-by-step guide `panduan/index.html` (install + daily use, "Sudah" marks
kept in localStorage). Both share `site.css` and `site.js` (language, light/dark switch kept in
localStorage `ngomten-theme`, copy buttons), served from `assets/` with a hash in the URL. Logo files
come from `docs/brand/`, fonts from `apps/web/static/fonts/`; `scripts/site/build-ngomten.sh <out-dir>`
puts everything into one folder (it needs Bun, and npm once for three.js).

It lives at <https://ngomten.bagas.directory/>: Caddy serves `/var/www/ngomten` there (its own
`ngomten.bagas.directory` block). The old address `https://mokusocial.mokultur.com/ngomten/…`
redirects there. To update it on the server:

```bash
scripts/site/build-ngomten.sh /tmp/ngomten-site
sudo rsync -a --delete /tmp/ngomten-site/ /var/www/ngomten/
```

All links inside the page are relative, so the same folder also works at the root of a domain.

## The film (`alur/`)

"Ikuti satu link jadi tiga post": 24.6 seconds of three.js, one piece of content from a pasted link to
three platforms. It is a package of its own (`alur/package.json`), so the app does not carry three.js.

| File | What it holds |
|---|---|
| `motion.js` | the five steps in seconds, each with a `still`; easing and keyframes |
| `scene.js` | the desk, what lies on it and the choreography: `stage(t)` places everything for second `t` |
| `card.js` | the two shapes everything is made of: a board with rounded corners, and a flat print |
| `prints.js` | what is printed on them, drawn on canvases in the page's fonts, in both languages |
| `art.js` | the pour-over picture, drawn by a shader |
| `player.js` | the timeline under the film: play, pause, clips, dragging, keyboard, loading |
| `posters.mjs` | makes `posters/`, the stills for browsers without WebGL |

- Everything on screen is a function of the time alone, so any second can be shown on its own.
- Visitors download `alur.js` (2.5 KB compressed) with the page, and `alur-scene.js` (three.js and the
  scene, about 160 KB compressed) only when the section comes near. It stops while it is out of view or the
  tab is hidden, and draws fewer pixels on a device that can't keep up.
- With reduced motion it stands still until someone presses play. Without WebGL or JavaScript the section
  is a picture and five steps in words.
- A change in the film: look at it in the browser, then make new posters
  (`node site/ngomten/alur/posters.mjs <built site>`) and build again.
- `tests/site_flow.test.ts` and `tests/site_flow_browser.test.ts` hold the steps, the languages and the player.

## Screenshots

`shots/` holds the app screenshots (light and dark, 1200 and 2400 wide, WebP). They come from a
demo instance with its own database (seeded with `db:seed`, the workspace named "Ngomten Demo", stand-in
publishing accounts), taken with Playwright at 1440 × 900 and a device scale of 2. The sample posts and
pictures are our own; the Reel is the one from the film. Never take them from a real workspace.
The build script adds `?v=<hash of the file>` to every screenshot URL, so a retaken shot gets a
new URL past the CDN cache (Cloudflare keeps images for a week).
