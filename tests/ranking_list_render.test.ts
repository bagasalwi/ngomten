import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { LocalStorageProvider } from "../packages/storage/src";
import { RENDER_ASSET_ORIGIN, renderAssetUrl, routeRenderAssets } from "../apps/image-renderer/src/asset-route";
import { getBuiltInTemplateDefaults, mergeSlideStyle, newRankingRow, normalizeBrand, renderImageSlideHtml } from "../packages/template-engine/src";

/**
 * Ranking List renders: the server path (render.ts: stills and logos through the render route,
 * fonts from RENDER_ASSET_ORIGIN, 1080-wide page, screenshot) at 4:5 and 9:16, legibility of a
 * long list of short titles, the overflow guard, and the client export (client-renderer.ts,
 * SVG foreignObject) against the server PNG. PNGs and side-by-sides go to RANKING_EVIDENCE_DIR
 * (default: a temp folder). No database.
 */
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");
const ROOT = path.resolve(import.meta.dir, "..");
const EVIDENCE = process.env.RANKING_EVIDENCE_DIR || path.join(os.tmpdir(), "ranking-evidence");
const brand = normalizeBrand({ primaryLogoUrl: "/logos/logo-mokultur.png", primaryLogoName: "Mokultur", secondaryLogoUrl: "/logos/logo-ngobrolin.png", secondaryLogoName: "Ngobrolin Kultur", instagram: "@mokultur", highlight: "#F1FF32", accent: "#AD171C" }, "Mokultur");
const dataUri = async (file: string) => `data:image/png;base64,${(await fs.readFile(path.join(ROOT, "apps/web/static", file))).toString("base64")}`;
const LOGO_KEY = "branding/ws_test/ranking-logo_test.png";

let browser: any;
let storage: LocalStorageProvider;
let tmp = "";
let bundle: any;
let server: ReturnType<typeof Bun.serve>;
const stills = ["content/rank/row-1.png", "content/rank/row-2.png", "content/rank/row-3.png", "content/rank/row-4.png"];
const sources = stills.map((key, i) => ({ id: `ast_row_${i + 1}`, type: "image", mimeType: "image/png", url: `/api/storage/${key}` }));

const ROWS_4 = () => [
  newRankingRow({ id: "a", image: "ast_row_1", title: "Langit Senja", pillLeft: "SEASON 4", pillRight: "Episode 2", value: "9.6", credit: "@sumbergambar" }),
  newRankingRow({ id: "b", image: "ast_row_2", titleMode: "logo", titleLogo: `/api/storage/${LOGO_KEY}`, title: "Logo Seri", pillLeft: "SEASON 2", pillRight: "Episode 3", value: "9.4" }),
  newRankingRow({ id: "c", image: "ast_row_3", title: "Kota Hujan Abadi", titleFont: "sans", pillLeft: "SEASON 1", pillRight: "Episode 3", value: "9,0", credit: "© Studio" }),
  newRankingRow({ id: "d", image: "ast_row_4", title: "Pedang", titleFont: "condensed", pillLeft: "SEASON 2", pillRight: "Episode 2", value: "8.95", cropX: 30, zoom: 1.4 }),
];
const ROWS_8 = () => ["Aoi", "Rin", "Kai", "Yui", "Sora", "Mei", "Ren", "Nao"].map((title, i) => newRankingRow({ id: `s${i}`, image: `ast_row_${(i % 4) + 1}`, title, pillLeft: "EP", pillRight: `${i + 1}`, value: (9.5 - i * 0.3).toFixed(1) }));
const CASES = [
  { name: "4x5", width: 1080, height: 1350, content: { title: "WEEKLY **ANIME** RATING", subtitle: "WEEK 3 • SPRING • APRIL 13-19, 2026 • IMDb", valueType: "score", scoreDecimals: 1, sortMode: "value", rows: ROWS_4() }, style: {} },
  { name: "9x16", width: 1080, height: 1920, content: { title: "TOP 8 KARAKTER", subtitle: "PILIHAN REDAKSI • 2026", valueType: "rank", rows: ROWS_8() }, style: { rankingFormat: "9:16", rankingValueStyle: "filled", rankingTitleFont: "sans" } },
];
const styleFor = (style: Record<string, any>) => mergeSlideStyle(getBuiltInTemplateDefaults("tmpl_ranking_list_images"), { editorialStyle: style });

/** The server render (as render.ts does it): route-served images and fonts, one page per canvas. */
async function serverRender(c: (typeof CASES)[number]) {
  const context = await browser.newContext({ viewport: { width: c.width, height: c.height }, deviceScaleFactor: 1 });
  try {
    await routeRenderAssets(context, storage);
    const page = await context.newPage();
    const rows = c.content.rows as any[];
    const html = renderImageSlideHtml({
      design: "ranking-list", slideType: "cover", content: c.content, style: styleFor(c.style), brand,
      images: { rows: rows.map((row) => renderAssetUrl(stills[Number(row.image.slice(-1)) - 1])), rowLogos: rows.map((row) => (row.titleMode === "logo" ? renderAssetUrl(LOGO_KEY) : undefined)) },
      logoUrl: await dataUri("logos/logo-mokultur.png"), logoAltUrl: await dataUri("logos/logo-ngobrolin.png"), fontOrigin: RENDER_ASSET_ORIGIN,
    });
    await page.setContent(html, { waitUntil: "networkidle" });
    await page.evaluate(async () => { await document.fonts.ready; await Promise.all(Array.from(document.images).map((img) => img.decode())); });
    await page.waitForFunction(() => document.body.dataset.layoutReady === "true", undefined, { timeout: 5000 });
    const facts = await page.evaluate(() => ({
      overflow: document.body.dataset.overflow || "",
      title: parseFloat(getComputedStyle(document.querySelector(".rl-title")!).fontSize),
      names: Array.from(document.querySelectorAll(".rl-name[data-fit]")).map((el) => parseFloat(getComputedStyle(el).fontSize)),
      pills: Array.from(document.querySelectorAll(".rl-pill")).map((el) => parseFloat(getComputedStyle(el).fontSize)),
      values: Array.from(document.querySelectorAll(".rl-value")).map((el) => parseFloat(getComputedStyle(el).fontSize)),
      valueTexts: Array.from(document.querySelectorAll(".rl-value")).map((el) => el.textContent),
      rows: Array.from(document.querySelectorAll(".rl-row")).map((el) => el.getBoundingClientRect()).map((r) => ({ top: Math.round(r.top), bottom: Math.round(r.bottom) })),
      images: Array.from(document.images).every((img) => img.complete && img.naturalWidth > 0),
      fonts: ["400 50px 'Lilita One'", "800 50px 'Barlow Condensed'", "900 50px Inter"].every((font) => document.fonts.check(font)),
    }));
    const png: Buffer = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: c.width, height: c.height } });
    return { facts, png };
  } finally {
    await context.close();
  }
}

beforeAll(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "ranking-render-"));
  storage = new LocalStorageProvider(tmp);
  await fs.mkdir(EVIDENCE, { recursive: true });
  browser = await chromium.launch({ headless: true });
  // Stand-in stills (gradients with shapes) and a transparent title logo, drawn by Chromium.
  const page = await browser.newPage();
  const drawn: string[] = await page.evaluate(() => {
    const out: string[] = [];
    const palettes = [["#2E4A6B", "#E8C27A"], ["#4B2E5E", "#7FD1C7"], ["#1E5B3A", "#F2E3B3"], ["#6B2E2E", "#9DB7E8"]];
    for (const [a, b] of palettes) {
      const c = document.createElement("canvas"); c.width = 960; c.height = 540; const x = c.getContext("2d")!;
      const g = x.createLinearGradient(0, 0, 960, 540); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, 960, 540);
      x.fillStyle = "rgba(255,255,255,.55)"; x.beginPath(); x.arc(620, 250, 170, 0, Math.PI * 2); x.fill();
      x.fillStyle = "#C0392B"; x.fillRect(760, 330, 140, 140);
      out.push(c.toDataURL("image/png"));
    }
    const logo = document.createElement("canvas"); logo.width = 600; logo.height = 220; const l = logo.getContext("2d")!;
    l.fillStyle = "#FFFFFF"; l.font = "italic 900 120px serif"; l.textAlign = "center"; l.textBaseline = "middle"; l.fillText("Logo", 300, 110);
    l.strokeStyle = "#F1FF32"; l.lineWidth = 8; l.strokeRect(20, 20, 560, 180);
    out.push(logo.toDataURL("image/png"));
    return out;
  });
  await page.close();
  for (const [i, uri] of drawn.entries()) await storage.put(i < 4 ? stills[i] : LOGO_KEY, Buffer.from(uri.split(",")[1], "base64"), "image/png");
  bundle = await Bun.build({ entrypoints: [path.join(ROOT, "apps/web/src/lib/client-renderer.ts")], target: "browser" });
  expect(bundle.success).toBe(true);
  // The app's routes the client export uses: storage, bundled logos, the mirrored fonts.
  server = Bun.serve({ port: 0, async fetch(request) {
    const pathname = decodeURIComponent(new URL(request.url).pathname);
    if (pathname === "/client.js") return new Response(bundle.outputs[0], { headers: { "Content-Type": "text/javascript" } });
    if (pathname.startsWith("/api/storage/")) return new Response(Bun.file(path.join(tmp, pathname.slice("/api/storage/".length))));
    if (pathname.startsWith("/logos/")) return new Response(Bun.file(path.join(ROOT, "apps/web/static", pathname)));
    if (pathname.startsWith("/fonts-cors/embedded/")) {
      const { embeddedFontFile } = await import("../packages/template-engine/src");
      const file = embeddedFontFile(pathname.slice("/fonts-cors/embedded/".length));
      return file ? new Response(Buffer.from(file.base64, "base64"), { headers: { "Content-Type": file.type, "Access-Control-Allow-Origin": "*" } }) : new Response("", { status: 404 });
    }
    if (pathname.startsWith("/fonts-cors/google/")) return new Response(Bun.file(path.join(ROOT, "apps/web/static/fonts/google", pathname.slice("/fonts-cors/google/".length))), { headers: { "Access-Control-Allow-Origin": "*" } });
    return new Response("<!doctype html><html><body></body></html>", { headers: { "Content-Type": "text/html" } });
  } });
}, 60000);

afterAll(async () => {
  await browser?.close();
  server?.stop(true);
  if (tmp) await fs.rm(tmp, { recursive: true, force: true });
});

const results: Record<string, { facts: any; png: Buffer }> = {};

describe("Ranking List server render", () => {
  test("4:5 with four rows: logos, sorted scores, a logo title, credits, everything fits", async () => {
    const result = await serverRender(CASES[0]);
    results["4x5"] = result;
    await fs.writeFile(path.join(EVIDENCE, "server-4x5.png"), result.png);
    const { facts } = result;
    expect(facts.overflow).toBe("");
    expect(facts.images).toBe(true);
    expect(facts.fonts).toBe(true);
    // Sorted high to low; "9,0" and "8.95" formatted with one decimal.
    expect(facts.valueTexts).toEqual(["9.6", "9.4", "9.0", "9.0"]);
    expect(facts.rows).toHaveLength(4);
    expect(facts.rows[3].bottom).toBeLessThanOrEqual(1350 - 40);
    expect(facts.title).toBeGreaterThanOrEqual(80);
    expect(new Set(facts.values).size).toBe(1);
    expect(facts.values[0]).toBeGreaterThan(130);
    const png = new Uint8Array(result.png);
    expect([png[16] << 24 | png[17] << 16 | png[18] << 8 | png[19], png[20] << 24 | png[21] << 16 | png[22] << 8 | png[23]]).toEqual([1080, 1350]);
  }, 60000);

  test("9:16 with eight short titles stays legible", async () => {
    const result = await serverRender(CASES[1]);
    results["9x16"] = result;
    await fs.writeFile(path.join(EVIDENCE, "server-9x16.png"), result.png);
    const { facts } = result;
    expect(facts.overflow).toBe("");
    expect(facts.valueTexts).toEqual(["#1", "#2", "#3", "#4", "#5", "#6", "#7", "#8"]);
    expect(facts.rows).toHaveLength(8);
    expect(facts.rows[7].bottom).toBeLessThanOrEqual(1920 - 60);
    // At the 1080-wide export: titles at least 36 px, pills 13 px, values 90 px.
    expect(Math.min(...facts.names)).toBeGreaterThanOrEqual(36);
    expect(Math.min(...facts.pills)).toBeGreaterThanOrEqual(13);
    expect(Math.min(...facts.values)).toBeGreaterThanOrEqual(90);
  }, 60000);

  test("texts that cannot fit are reported in Indonesian", async () => {
    const long = { ...CASES[0], content: { ...CASES[0].content, title: "SUPERKALIFRAGILISTIKEKSPIALIDOSIUSKOMPLEKSITASMAKSIMUMTANPASPASI", rows: [newRankingRow({ image: "ast_row_1", title: "Antidisestablishmentarianismeyangsangatpanjang", value: "9.9" }), ...ROWS_4().slice(1)] } };
    const { facts } = await serverRender(long);
    expect(facts.overflow).toContain("Judul terlalu panjang. Persingkat judulnya.");
    expect(facts.overflow).toContain("Judul baris 1 terlalu panjang. Persingkat atau pakai logo judul.");
  }, 60000);
});

describe("Ranking List editor preview", () => {
  test("the 360-px preview fits every text like the 1080-px render", async () => {
    for (const c of CASES) {
      // The editor's preview: the same document (linked fonts, live-body script) in a 360-wide frame.
      const { linkEmbeddedFonts } = await import("../packages/template-engine/src");
      const { withLiveBody } = await import("../apps/web/src/lib/live-document");
      const rows = c.content.rows as any[];
      const html = (fontOrigin: string, width: number) => renderImageSlideHtml({
        design: "ranking-list", slideType: "cover", content: c.content, style: styleFor(c.style), brand,
        images: { rows: rows.map((row) => `${server.url.origin}/api/storage/${stills[Number(row.image.slice(-1)) - 1]}`), rowLogos: rows.map((row) => (row.titleMode === "logo" ? `${server.url.origin}/api/storage/${LOGO_KEY}` : undefined)) },
        logoUrl: `${server.url.origin}/logos/logo-mokultur.png`, logoAltUrl: `${server.url.origin}/logos/logo-ngobrolin.png`, fontOrigin,
      }) + `<!--${width}-->`;
      const sizes = async (width: number, preview: boolean) => {
        const page = await browser.newPage({ viewport: { width, height: Math.round(width * c.height / c.width) } });
        try {
          await page.goto(server.url.href);
          const doc = preview ? withLiveBody(linkEmbeddedFonts(html(server.url.origin, width), server.url.origin)) : html(server.url.origin, width);
          await page.setContent(doc, { waitUntil: "networkidle" });
          await page.waitForFunction(() => document.body.dataset.layoutReady === "true", undefined, { timeout: 10000 });
          if (preview) await page.screenshot({ path: path.join(EVIDENCE, `preview-${c.name}-${width}.png`) });
          return await page.evaluate(() => {
            const scale = document.querySelector("main")!.clientWidth / 1080;
            return { overflow: document.body.dataset.overflow || "", sizes: Array.from(document.querySelectorAll("[data-fit]")).map((el) => parseFloat(getComputedStyle(el).fontSize) / scale) };
          });
        } finally {
          await page.close();
        }
      };
      const render = await sizes(1080, false);
      const preview = await sizes(360, true);
      expect(preview.overflow).toBe(render.overflow);
      expect(preview.sizes).toHaveLength(render.sizes.length);
      const worst = Math.max(...render.sizes.map((size, i) => Math.abs(size - preview.sizes[i])));
      console.log(`[ranking preview ${c.name}] ${render.sizes.length} fitted texts, largest difference ${worst.toFixed(2)} export px`);
      expect(worst).toBeLessThanOrEqual(3);
    }
  }, 120000);
});

describe("Ranking List client export", () => {
  test("matches the server render at 4:5 and 9:16, and refuses overflowing texts", async () => {
    const page = await browser.newPage();
    try {
      await page.goto(server.url.href);
      for (const c of CASES) {
        const png = await page.evaluate(async ({ c, sources, brand, config }: any) => {
          const { renderClientCarousel } = await import("/client.js");
          const [blob] = await renderClientCarousel({ type: "carousel", templateId: "tmpl_ranking_list_images", width: 1080, height: c.height, config, slides: [{ id: "one", templateSlideType: "cover", content: c.content, styleOverrides: { editorialStyle: c.style } }], sources, logoUrl: "/logos/logo-mokultur.png", logoAltUrl: "/logos/logo-ngobrolin.png", brand, limits: { maxArtifactBytes: 25_000_000 } }, () => {});
          return await new Promise<string>((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.readAsDataURL(blob); });
        }, { c, sources, brand, config: getBuiltInTemplateDefaults("tmpl_ranking_list_images") });
        const client = Buffer.from(png.split(",")[1], "base64");
        await fs.writeFile(path.join(EVIDENCE, `client-${c.name}.png`), client);
        const server = results[c.name]?.png || (await serverRender(c)).png;
        // Pixel comparison in the browser, plus a side-by-side (server | client | difference ×4).
        const diff = await page.evaluate(async ({ a, b, width, height }: any) => {
          const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src; });
          const [ia, ib] = await Promise.all([load(a), load(b)]);
          const pixels = (img: HTMLImageElement) => { const c = document.createElement("canvas"); c.width = width; c.height = height; const x = c.getContext("2d")!; x.drawImage(img, 0, 0); return x.getImageData(0, 0, width, height).data; };
          const pa = pixels(ia), pb = pixels(ib);
          const out = document.createElement("canvas"); out.width = width * 3; out.height = height; const ox = out.getContext("2d")!;
          ox.drawImage(ia, 0, 0); ox.drawImage(ib, width, 0);
          const d = ox.createImageData(width, height);
          let off = 0, total = 0;
          for (let i = 0; i < pa.length; i += 4) {
            const m = Math.max(Math.abs(pa[i] - pb[i]), Math.abs(pa[i + 1] - pb[i + 1]), Math.abs(pa[i + 2] - pb[i + 2]));
            total += m; if (m > 48) off++;
            d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.min(255, m * 4); d.data[i + 3] = 255;
          }
          ox.putImageData(d, width * 2, 0);
          return { off: off / (width * height), mean: total / (width * height), sideBySide: out.toDataURL("image/png"), size: [ib.naturalWidth, ib.naturalHeight] };
        }, { a: `data:image/png;base64,${server.toString("base64")}`, b: png, width: c.width, height: c.height });
        await fs.writeFile(path.join(EVIDENCE, `parity-${c.name}.png`), Buffer.from(diff.sideBySide.split(",")[1], "base64"));
        console.log(`[ranking parity ${c.name}] pixels off >48: ${(diff.off * 100).toFixed(3)}%, mean channel diff ${diff.mean.toFixed(3)}`);
        expect(diff.size).toEqual([c.width, c.height]);
        expect(diff.off).toBeLessThan(0.01);
        expect(diff.mean).toBeLessThan(2);
      }
      const refused = await page.evaluate(async ({ sources, brand }: any) => {
        const { renderClientCarousel } = await import("/client.js");
        const rows = [{ id: "x", image: "ast_row_1", title: "Antidisestablishmentarianismeyangsangatpanjang", value: "9" }, { id: "y", title: "B", value: "8" }];
        try { await renderClientCarousel({ type: "carousel", templateId: "tmpl_ranking_list_images", width: 1080, height: 1350, config: {}, slides: [{ id: "one", templateSlideType: "cover", content: { title: "T", rows }, styleOverrides: {} }], sources, brand, limits: { maxArtifactBytes: 25_000_000 } }, () => {}); return "rendered"; } catch (error: any) { return error.message; }
      }, { sources, brand });
      expect(refused).toBe("Judul baris 1 terlalu panjang. Persingkat atau pakai logo judul.");
      const incomplete = await page.evaluate(async ({ brand }: any) => {
        const { renderClientCarousel } = await import("/client.js");
        try { await renderClientCarousel({ type: "carousel", templateId: "tmpl_ranking_list_images", width: 1080, height: 1350, config: {}, slides: [{ id: "one", templateSlideType: "cover", content: { title: "T", rows: [{ title: "A", value: "x" }, { title: "B", value: "8" }] }, styleOverrides: {} }], sources: [], brand, limits: { maxArtifactBytes: 25_000_000 } }, () => {}); return "rendered"; } catch (error: any) { return error.message; }
      }, { brand });
      expect(incomplete).toBe("Nilai baris 1 harus angka, misalnya 9.6.");
    } finally {
      await page.close();
    }
  }, 120000);
});
