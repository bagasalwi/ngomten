import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { MOKULTUR } from "./helpers/mokultur-brand";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * The editor previews keep one document per iframe and update it in place (liveDocument). For
 * every iframe preview (Reels Card, Music, Highlight, the music layouts, Reels Quote / Compare /
 * Facts, the editorial image designs and pop-culture reels) a "live" preview goes through a run of
 * edits, ending on a config that a "fresh" preview renders directly: the frame documents must be
 * identical, the screenshots (taken in the same place) the same up to rasterization noise (a few
 * anti-aliased pixels at rounded corners and on resampled logos), the drag targets the same, and the
 * live preview must not have reloaded its frames for body-only edits. Mismatching screenshots go to PREVIEW_LIVE_SCREENSHOTS.
 */
const PORT = 3024;
/** Pixels at the edge of a letter that may differ more (Compare has one of 230,400 on this machine). */
const EDGE_PIXELS = 3;
const SAMPLE = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="720"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#3D5C65"/><stop offset="1" stop-color="#BD9B74"/></linearGradient></defs><rect width="1080" height="720" fill="url(#g)"/><circle cx="760" cy="300" r="170" fill="#E9D8B4" opacity=".75"/></svg>');

/** A preview, the config it starts from, the edits, and whether those edits may reload a frame (head changes). */
type Case = { name: string; kind: string; start: Record<string, any>; steps: Array<Record<string, any>>; reloads?: boolean };
const typed = (key: string, text: string, base: Record<string, any> = {}) => Array.from({ length: Math.ceil(text.length / 3) }, (_, i) => ({ ...base, [key]: text.slice(0, (i + 1) * 3) }));
const facts = (title: string) => [{ title, body: "Satu atau dua kalimat penjelas fakta.", source: "Sumber fakta", seconds: null }, { title: "Fakta kedua", body: "Penjelas.", source: "Sumber", seconds: null }, { title: "Fakta ketiga", body: "Penjelas.", source: "Sumber", seconds: null }];
const editorial = (design: string, extra: Record<string, any> = {}) => ({ design, headline: "Judul awal", category: "Anime", summary: "Ringkasan singkat cerita.", source: "© Pemilik karya", imageUrl: SAMPLE, style: {}, ...extra });
const CASES: Case[] = [
  { name: "reels-card", kind: "reels-card", start: { headline: "Judul awal" }, steps: [...typed("headline", "Cerita **di balik** layar yang cukup panjang"), { headline: "Cerita **di balik** layar", source: "© Studio" }] },
  { name: "music", kind: "music", start: { songTitle: "Awal", songArtist: "Artis" }, steps: [...typed("songTitle", "Judul lagu yang baru"), { songTitle: "Judul lagu yang baru", songArtist: "YOASOBI", creditLine: "© Label" }] },
  { name: "highlight", kind: "highlight", start: { headline: "Judul awal" }, steps: [...typed("headline", "Momen terbaik\nminggu ini"), { headline: "Momen terbaik\nminggu ini", labelLine1: "Artis", labelLine2: "Lagu" }] },
  // Japanese text adds Noto Sans JP to the overlay's fonts: a different head, so the frame reloads once.
  { name: "now-playing", kind: "music-layout", start: { layoutStyle: "music-now-playing", songTitle: "Awal", songArtist: "Artis" }, reloads: true,
    steps: [...typed("songTitle", "Judul baru", { layoutStyle: "music-now-playing" }), { layoutStyle: "music-now-playing", songTitle: "夜に駆ける" }, { layoutStyle: "music-now-playing", songTitle: "Judul baru", songArtist: "YOASOBI" }] },
  { name: "anime-credit", kind: "music-layout", start: { layoutStyle: "music-anime-credit", songTitle: "Awal", seriesName: "Seri" }, steps: typed("seriesName", "Judul anime panjang", { layoutStyle: "music-anime-credit", songTitle: "Awal" }) },
  { name: "quote", kind: "reels-design", start: { layoutStyle: "reels-quote", quoteText: "Awal" }, steps: typed("quoteText", "Kalau besok kota ini hilang, aku mau mengingat senjanya.", { layoutStyle: "reels-quote" }) },
  { name: "compare", kind: "reels-design", start: { layoutStyle: "reels-compare", headline: "Awal" }, steps: typed("headline", "Versi 1 vs Versi 2: **apa yang berubah?**", { layoutStyle: "reels-compare" }) },
  { name: "facts", kind: "reels-design", start: { layoutStyle: "reels-facts", facts: facts("Awal") },
    steps: Array.from({ length: 8 }, (_, i) => ({ layoutStyle: "reels-facts", facts: facts("Fakta pertama yang menarik".slice(0, 4 + i * 3)) })) },
  ...["classic", "cinema", "news-poster", "fact-card", "single-image", "pop-culture-spotlight"].map((design): Case => ({
    name: `editorial-${design}`, kind: "editorial", start: editorial(design),
    // Classic White's title goes from bold to regular with the first bold word in it: a rule in the head.
    ...(design === "classic" ? { reloads: true } : {}),
    steps: [...typed("headline", "Cerita **di balik** layar yang cukup panjang", editorial(design)).map((step) => ({ ...editorial(design), ...step })), editorial(design, { headline: "Cerita **di balik** layar", summary: "Ringkasan baru." })],
  })),
  // The highlight script paints behind bold words and keeps observing the title: its observers are
  // dropped and it runs again with every new body.
  ...["news-poster", "cinema"].map((design): Case => {
    const style = { headline: { emphasisBackgroundEnabled: true, emphasisBackgroundColor: "#F1FF32" } };
    return { name: `editorial-${design}-highlight`, kind: "editorial", start: editorial(design, { style }),
      steps: typed("headline", "Cerita **di balik** layar yang **cukup** panjang", editorial(design, { style })) };
  }),
];

test("editor previews updated in place look and measure like freshly rendered ones", async () => {
  const root = resolve("apps/web");
  const shots = process.env.PREVIEW_LIVE_SCREENSHOTS || await mkdtemp(join(tmpdir(), "preview-live-"));
  const files = ["preview-live.html", "preview-live.ts", "preview-live.vite.ts", "PreviewLiveHarness.svelte"].map((name) => resolve(root, name));
  await writeFile(files[2], `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await writeFile(files[0], '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link href="/fonts/google/app.css" rel="stylesheet"></head><body><div id="live" data-side="live" style="width:360px"></div><script type="module" src="/preview-live.ts"></script></body></html>');
  await writeFile(files[3], `<script>
    import ReelsCardPreview from './src/lib/components/ReelsCardPreview.svelte';
    import MusicLyricsPreview from './src/lib/components/MusicLyricsPreview.svelte';
    import HighlightPreview from './src/lib/components/HighlightPreview.svelte';
    import MusicLayoutPreview from './src/lib/components/MusicLayoutPreview.svelte';
    import ReelsDesignPreview from './src/lib/components/ReelsDesignPreview.svelte';
    import EditorialPreview from './src/lib/components/EditorialPreview.svelte';
    export let state;
  </script>
  {#if $state}
    {#key $state.key}
      {#if $state.kind === 'reels-card'}<ReelsCardPreview config={$state.config} />
      {:else if $state.kind === 'music'}<MusicLyricsPreview config={$state.config} />
      {:else if $state.kind === 'highlight'}<HighlightPreview config={$state.config} />
      {:else if $state.kind === 'music-layout'}<MusicLayoutPreview config={$state.config} />
      {:else if $state.kind === 'reels-design'}<ReelsDesignPreview config={$state.config} />
      {:else if $state.kind === 'editorial'}<div class="editorial-box" style="width:360px;height:450px"><EditorialPreview input={$state.config} /></div>{/if}
    {/key}
  {/if}`);
  await writeFile(files[1], `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import Harness from './PreviewLiveHarness.svelte';
    import './src/app.css';
    const context = () => new Map([[Symbol.for('ngomten.workspace-brand'), writable(${JSON.stringify(MOKULTUR)})]]);
    const live = writable(null);
    mount(Harness, { target: document.getElementById('live')!, props: { state: live }, context: context() });
    Object.assign(window as any, { live });
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", "preview-live.vite.ts", "--port", String(PORT)], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const failures: string[] = [];
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      try { if ((await fetch(`http://127.0.0.1:${PORT}/preview-live.html`)).ok) break; } catch {}
      await Bun.sleep(500);
    }
    const page = await browser.newPage({ viewport: { width: 1000, height: 1100 } });
    const errors: string[] = [];
    page.on("pageerror", (error: Error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${PORT}/preview-live.html`);
    await page.waitForFunction(() => (window as any).live);

    /** Every preview frame of one side has its document (same-origin ones: a body; editorial ones: loaded). */
    const settle = async (side: string) => {
      await page.waitForFunction((side: string) => {
        const frames = Array.from(document.querySelectorAll<HTMLIFrameElement>(`[data-side=${side}] iframe`));
        return frames.length > 0 && frames.every((frame) => frame.sandbox.contains("allow-same-origin") ? (frame.contentDocument?.body?.childElementCount || 0) > 0 : true);
      }, side, { timeout: 15000 });
      await page.waitForTimeout(1200);
    };
    const shoot = (side: string) => page.locator(`[data-side=${side}] :is(.canva-preview-canvas, .editorial-box)`).first().screenshot({ animations: "disabled" });
    /** The preview frames' documents as they are now (the editorial ones through Playwright's frame access). */
    const documents = async () => {
      const out: string[] = [];
      for (const handle of await page.locator("[data-side=live] iframe").elementHandles()) {
        const frame = await handle.contentFrame();
        out.push(frame ? await frame.evaluate(() => document.documentElement.outerHTML) : "");
      }
      return out;
    };
    /** Pixels that differ at all, and by more than 48 in a channel (rasterization noise stays far below). */
    const difference = (a: Buffer, b: Buffer) => page.evaluate(async ([a, b]) => {
      const load = async (data: string) => { const img = new Image(); img.src = `data:image/png;base64,${data}`; await img.decode(); const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const x = c.getContext("2d")!; x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height); };
      const [pa, pb] = [await load(a), await load(b)];
      if (pa.width !== pb.width || pa.height !== pb.height) return { size: false, any: -1, large: -1, total: 0 };
      let any = 0, large = 0;
      for (let i = 0; i < pa.data.length; i += 4) {
        const d = Math.max(Math.abs(pa.data[i] - pb.data[i]), Math.abs(pa.data[i + 1] - pb.data[i + 1]), Math.abs(pa.data[i + 2] - pb.data[i + 2]));
        if (d) any++;
        if (d > 48) large++;
      }
      return { size: true, any, large, total: pa.width * pa.height };
    }, [a.toString("base64"), b.toString("base64")]);
    const targets = (side: string) => page.evaluate((side: string) => Array.from(document.querySelectorAll(`[data-side=${side}] .drag-layer`)).map((el) => el.getAttribute("style")), side);

    for (const [index, item] of CASES.entries()) {
      const key = `${item.name}-${index}`;
      await page.evaluate(({ key, item }) => (window as any).live.set({ key, kind: item.kind, config: item.start }), { key, item });
      await settle("live");
      await page.evaluate(() => {
        const w = window as any;
        w.reloads = 0;
        document.querySelectorAll("[data-side=live] iframe").forEach((frame) => frame.addEventListener("load", () => { w.reloads += 1; }));
      });
      for (const step of item.steps) {
        await page.evaluate(({ key, item, step }) => (window as any).live.set({ key, kind: item.kind, config: step }), { key, item, step });
        await page.waitForTimeout(40);
      }
      const last = item.steps[item.steps.length - 1];
      await settle("live");
      const a = await shoot("live"), ta = await targets("live"), da = await documents();
      const reloads = await page.evaluate(() => (window as any).reloads);
      // The same config rendered by a new preview, in the same place (sub-pixel positions match).
      await page.evaluate(({ key, item, last }) => (window as any).live.set({ key: `${key}-fresh`, kind: item.kind, config: last }), { key, item, last });
      await settle("live");
      const b = await shoot("live"), tb = await targets("live"), db = await documents();
      const diff = await difference(a, b);
      if (JSON.stringify(da) !== JSON.stringify(db)) failures.push(`${item.name}: the live frame documents differ from fresh ones`);
      if (!diff.size || diff.large > EDGE_PIXELS || diff.any > diff.total * 0.005) {
        failures.push(`${item.name}: the live preview looks different (${JSON.stringify(diff)})`);
        await writeFile(join(shots, `${item.name}-live.png`), a);
        await writeFile(join(shots, `${item.name}-fresh.png`), b);
      }
      if (JSON.stringify(ta) !== JSON.stringify(tb)) failures.push(`${item.name}: drag targets ${JSON.stringify(ta)} vs ${JSON.stringify(tb)}`);
      if (!item.reloads && reloads > 0) failures.push(`${item.name}: ${reloads} frame reloads for body-only edits`);
      if (item.reloads && reloads === 0) failures.push(`${item.name}: a head change should reload the frame`);
      console.log(`${item.name}: documents ${JSON.stringify(da) === JSON.stringify(db) ? "identical" : "DIFFERENT"}, ${diff.any} px differ (${diff.large} by more than 48), ${ta.length} drag targets, ${reloads} reloads`);
    }
    expect(errors).toEqual([]);
    expect(failures).toEqual([]);
  } finally {
    await browser.close();
    server.kill();
    await Promise.all(files.map((file) => unlink(file).catch(() => {})));
  }
}, 240000);
