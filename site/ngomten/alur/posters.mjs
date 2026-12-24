// Photographs the film for browsers without WebGL and for the moment before it has loaded:
//   scripts/site/build-ngomten.sh <out> && node site/ngomten/alur/posters.mjs <out>
// then build once more, so the site carries the new pictures. Needs Playwright (apps/web).
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { createRequire } from "node:module";

const here = import.meta.dirname;
const site = resolve(process.argv[2] ?? "");
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? join(here, "../../../apps/web/package.json"))("playwright");
const types = { ".js": "text/javascript", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".css": "text/css", ".html": "text/html" };
const page0 = `<!doctype html><link rel="stylesheet" href="assets/site.css"><canvas style="width:1200px;height:880px"></canvas>`;
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  try {
    const body = path === "/" ? page0 : await readFile(join(site, path));
    res.writeHead(200, { "content-type": types[extname(path)] ?? "text/html" }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0, "127.0.0.1");
await new Promise((done) => server.on("listening", done));

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 0.8 });
await page.goto(`http://127.0.0.1:${server.address().port}/`);
for (const lang of ["id", "en"]) for (const theme of ["light", "dark"]) {
  const data = await page.evaluate(async ([lang, dark]) => {
    const { createFlow } = await import("/assets/alur-scene.js");
    const canvas = document.querySelector("canvas");
    window.film ??= await createFlow(canvas, { lang, dark });
    film.setLook({ lang, dark });
    film.draw(12.55);
    return canvas.toDataURL("image/webp", 0.76);
  }, [lang, theme === "dark"]);
  const file = join(here, "posters", `poster-${lang}-${theme}.webp`);
  await writeFile(file, Buffer.from(data.split(",")[1], "base64"));
  console.log(file);
}
await browser.close();
server.close();
