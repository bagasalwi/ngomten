import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseByteRange } from "../apps/web/src/lib/http-range";
import { MOKULTUR } from "./helpers/mokultur-brand";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * The blurred backgrounds (VideoBackdrop) draw the playing clip into a small canvas instead of
 * decoding the file a second time. Against the markup they replace (a second muted <video> under
 * the same CSS blur, at the same time) they must look the same, and they must move with playback.
 * Covers Music (blur-backdrop), Now Playing and Reels Quote, at their default blur and at a weak one.
 */
const PORT = 3026;

test("blurred backdrops drawn from the playing video look like a second blurred video", async () => {
  const root = resolve("apps/web");
  const work = await mkdtemp(join(tmpdir(), "video-backdrop-"));
  const clip = join(work, "clip.mp4");
  const ffmpeg = Bun.spawn(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=1280x720:r=30:d=4", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", clip], { stdout: "ignore", stderr: "ignore" });
  expect(await ffmpeg.exited).toBe(0);
  const bytes = await readFile(clip);
  const files = ["video-backdrop.html", "video-backdrop.ts", "video-backdrop.vite.ts", "VideoBackdropHarness.svelte"].map((name) => resolve(root, name));
  await writeFile(files[2], `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await writeFile(files[0], '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app" style="width:360px"></div><script type="module" src="/video-backdrop.ts"></script></body></html>');
  await writeFile(files[3], `<script>
    import MusicLyricsPreview from './src/lib/components/MusicLyricsPreview.svelte';
    import MusicLayoutPreview from './src/lib/components/MusicLayoutPreview.svelte';
    import ReelsDesignPreview from './src/lib/components/ReelsDesignPreview.svelte';
    export let state;
    const asset = { id: 'clip', storageKey: 'backdrop-clip.mp4', type: 'video', width: 1280, height: 720, duration: 4 };
  </script>
  {#if $state}{#key $state.key}
    {#if $state.kind === 'music'}<MusicLyricsPreview config={$state.config} {asset} />
    {:else if $state.kind === 'music-layout'}<MusicLayoutPreview config={$state.config} {asset} />
    {:else}<ReelsDesignPreview config={$state.config} {asset} />{/if}
  {/key}{/if}`);
  await writeFile(files[1], `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import Harness from './VideoBackdropHarness.svelte';
    const state = writable(null);
    mount(Harness, { target: document.getElementById('app')!, props: { state }, context: new Map([[Symbol.for('ngomten.workspace-brand'), writable(${JSON.stringify(MOKULTUR)})]]) });
    (window as any).state = state;
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", "video-backdrop.vite.ts", "--port", String(PORT)], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
  const results: string[] = [], failures: string[] = [];
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      try { if ((await fetch(`http://127.0.0.1:${PORT}/video-backdrop.html`)).ok) break; } catch {}
      await Bun.sleep(500);
    }
    const context = await browser.newContext({ viewport: { width: 800, height: 900 } });
    await context.route("**/api/storage/backdrop-clip.mp4", (route: any) => {
      const range = parseByteRange(route.request().headers().range || null, bytes.length);
      if (range === "unsatisfiable") return route.fulfill({ status: 416 });
      const body = range ? bytes.subarray(range.start, range.end + 1) : bytes;
      return route.fulfill({ status: range ? 206 : 200, contentType: "video/mp4", body, headers: { "Accept-Ranges": "bytes", "Content-Length": String(body.length), ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${bytes.length}` } : {}) } });
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error: Error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${PORT}/video-backdrop.html`);
    await page.waitForFunction(() => (window as any).state);
    // Only the background: no overlays, no clip on top.
    await page.addStyleTag({ content: ".canva-preview-canvas iframe, .canva-preview-canvas video:not([data-reference]), .canva-preview-canvas button, .canva-preview-canvas .music-lyrics-layer, .canva-preview-canvas .ml-lyrics-layer, .canva-preview-canvas .ml-clip, .canva-preview-canvas .rd-clip, .canva-preview-canvas .drag-media { visibility: hidden !important; }" });

    /** Mean and share of large per-channel differences between two screenshots. */
    const compare = (a: Buffer, b: Buffer) => page.evaluate(async ([a, b]) => {
      const load = async (data: string) => { const img = new Image(); img.src = `data:image/png;base64,${data}`; await img.decode(); const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const x = c.getContext("2d")!; x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
      const [pa, pb] = [await load(a), await load(b)];
      let sum = 0, large = 0;
      for (let i = 0; i < pa.length; i += 4) for (let k = 0; k < 3; k++) { const d = Math.abs(pa[i + k] - pb[i + k]); sum += d; if (d > 24) large++; }
      return { mean: sum / (pa.length / 4 * 3), large: large / (pa.length / 4 * 3) };
    }, [a.toString("base64"), b.toString("base64")]);

    const CASES = [
      { name: "music", kind: "music", config: { songTitle: "Lagu", mediaFit: "blur-backdrop" } },
      { name: "music weak blur", kind: "music", config: { songTitle: "Lagu", mediaFit: "blur-backdrop", blurIntensity: 2 } },
      { name: "now-playing", kind: "music-layout", config: { layoutStyle: "music-now-playing", songTitle: "Lagu" } },
      { name: "quote", kind: "reels-design", config: { layoutStyle: "reels-quote", quoteText: "Kutipan" } },
      { name: "quote weak blur", kind: "reels-design", config: { layoutStyle: "reels-quote", quoteText: "Kutipan", blurIntensity: 1 } },
    ];
    for (const [index, item] of CASES.entries()) {
      await page.evaluate(({ item, index }) => (window as any).state.set({ key: index, kind: item.kind, config: item.config }), { item, index });
      await page.waitForFunction(() => { const v = document.querySelector<HTMLVideoElement>(".canva-preview-canvas video"); return v && v.readyState >= 2; }, null, { timeout: 15000 });
      // The old markup, under the canvas: a second muted video with the canvas's CSS and object-fit: cover.
      await page.evaluate(async () => {
        const canvas = document.querySelector<HTMLCanvasElement>(".canva-preview-canvas canvas[aria-hidden]")!;
        const main = document.querySelector<HTMLVideoElement>(".canva-preview-canvas video")!;
        const reference = document.createElement("video");
        reference.dataset.reference = "";
        reference.muted = true;
        reference.src = main.currentSrc;
        reference.setAttribute("style", `${(canvas.getAttribute("style") || "").replace("display:block;", "")};object-fit:cover`);
        canvas.before(reference);
        canvas.dataset.display = canvas.style.display;
        await new Promise((resolve) => reference.addEventListener("loadeddata", resolve, { once: true }));
        for (const video of [main, reference]) { video.pause(); video.currentTime = 1.5; await new Promise((resolve) => video.addEventListener("seeked", resolve, { once: true })); }
        await new Promise((resolve) => setTimeout(resolve, 300));
      });
      const stage = page.locator(".canva-preview-canvas").first();
      const shot = async (show: "canvas" | "reference") => {
        await page.evaluate((show) => {
          // One or the other in the layout (the old video was inline in Quote's backdrop box).
          const canvas = document.querySelector<HTMLElement>(".canva-preview-canvas canvas[aria-hidden]")!, reference = document.querySelector<HTMLElement>("video[data-reference]")!;
          canvas.style.display = show === "canvas" ? canvas.dataset.display || "" : "none";
          reference.style.display = show === "reference" ? "" : "none";
        }, show);
        await page.waitForTimeout(150);
        return stage.screenshot();
      };
      const drawn = await shot("canvas"), reference = await shot("reference");
      const stats = await compare(drawn, reference);
      // Moving: play half a second, the canvas must change.
      await page.evaluate(async () => { const main = document.querySelector<HTMLVideoElement>(".canva-preview-canvas video:not([data-reference])")!; await main.play(); await new Promise((resolve) => setTimeout(resolve, 600)); main.pause(); await new Promise((resolve) => setTimeout(resolve, 200)); });
      const later = await shot("canvas");
      const motion = await compare(drawn, later);
      results.push(`${item.name}: mean difference ${stats.mean.toFixed(2)}/255, ${(stats.large * 100).toFixed(2)}% channels off by more than 24; after playing, mean change ${motion.mean.toFixed(2)}`);
      if (stats.mean > 2 || stats.large > 0.01) {
        failures.push(`${item.name}: the drawn backdrop differs from a blurred video (${JSON.stringify(stats)})`);
        if (process.env.BACKDROP_SCREENSHOTS) for (const [suffix, data] of [["drawn", drawn], ["reference", reference]] as const) await writeFile(join(process.env.BACKDROP_SCREENSHOTS, `${item.name}-${suffix}.png`), data);
      }
      if (motion.mean < 0.5) failures.push(`${item.name}: the backdrop did not follow playback`);
    }
    console.log(results.join("\n"));
    expect(errors).toEqual([]);
    expect(failures).toEqual([]);
  } finally {
    await browser.close();
    server.kill();
    await Promise.all(files.map((file) => unlink(file).catch(() => {})));
  }
}, 180000);
