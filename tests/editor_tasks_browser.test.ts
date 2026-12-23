import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { getBuiltInTemplateDefaults, IMAGE_DESIGNS, makeLayer, templateRegistry } from "../packages/template-engine/src";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * Every setting of every design belongs to a task of the rail (editor-tasks.ts): "Lainnya" is where
 * a control without a `data-task` lands, so no built-in template may have one, on any kind of page.
 */
const PORT = 3166, NAME = "editor-tasks-validation";
const videos = ((templateRegistry as any).list?.() ?? [...(templateRegistry as any).templates.values()]).filter((template: any) => template.type === "video").map((template: any) => ({ id: template.id, style: template.slug }));
const doc = (format: "4:5" | "9:16") => ({ version: 1, format, background: "#101014", layers: [
  ...(format === "9:16" ? [makeLayer("video", { x: 0, y: 0, w: 1080, h: 1920 }, "v")] : [makeLayer("image", { x: 0, y: 0, w: 1080, h: 700 }, "i")]),
  makeLayer("text", { bind: "title", x: 112, y: 800, w: 856, h: 218, size: 80 }, "t"),
] });
const PHOTOS = [...IMAGE_DESIGNS.map((design) => ({ id: design.id, mode: design.allowedModes.at(-1)!, config: { editorialStyle: (getBuiltInTemplateDefaults(design.id) as any).editorialStyle || {} } as object })),
  { id: "tmpl_layers", mode: "single", config: { layerTemplateId: "lt", layerTemplateName: "Uji", layerDoc: doc("4:5"), aspectRatio: "4:5" } }]
  .map((design) => ({ ...design, types: Object.keys(templateRegistry.get(design.id)?.slideTypes || { cover: 1 }).slice(0, design.mode === "carousel" ? undefined : 1) }));
const REELS = videos.map((video: any) => ({ ...video, config: { ...getBuiltInTemplateDefaults(video.id), layoutStyle: video.style, ...(video.id === "tmpl_layers_reel" ? { layerTemplateId: "lt", layerDoc: doc("9:16") } : {}) } }));

test("no setting of a built-in design is left under Lainnya", async () => {
  const root = resolve("apps/web"), files: string[] = [];
  const write = async (ext: string, body: string) => { const file = resolve(root, `${NAME}.${ext}`); files.push(file); await writeFile(file, body); };
  await write("vite.ts", `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/${NAME}.ts"></script></body></html>`);
  await write("ts", `
    import { mount, unmount, flushSync } from 'svelte'; import { readable } from 'svelte/store';
    import CanvaEditor from './src/lib/components/CanvaEditor.svelte'; import CarouselEditor from './src/lib/components/CarouselEditor.svelte';
    import { EDITOR_CHROME_CONTEXT } from './src/lib/editor-layout'; import './src/app.css';
    const context = new Map<any, any>([[EDITOR_CHROME_CONTEXT, readable({ backHref: '#', title: 'Uji', items: [] })]]);
    const target = document.getElementById('app')!, image = { id: 'image', contentId: 'fixture', role: 'source', type: 'image', storageKey: 'uji.svg', originalFilename: 'uji.svg' };
    const video = { id: 'video', contentId: 'fixture', role: 'source', type: 'video', storageKey: 'uji.mp4', originalFilename: 'uji.mp4', width: 640, height: 360, duration: 12 };
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
    /** The rail's tasks once it has settled, and what an unmarked block says. */
    const read = async () => {
      let before = '', now = '';
      for (let i = 0; i < 40; i++) { await wait(25); now = [...document.querySelectorAll<HTMLElement>('.studio-rail [data-task-id]')].map((el) => el.dataset.taskId).join(' '); if (now && now === before) break; before = now; }
      return now;
    };
    const props = { templates: [], captions: [], onSaveOutputConfig: async () => {}, onSaveTemplateDefault: async () => {}, onSave: async () => {}, onRender: async () => {} };
    (window as any).photo = async (design: any) => {
      const slides = design.types.map((type: string, index: number) => ({ id: 's' + index, outputId: 'out', position: index + 1, templateSlideType: type, content: { title: 'Judul', heading: 'Judul', body: 'Isi', image: 'image' }, styleOverrides: {} }));
      const output = { id: 'out', contentId: 'fixture', type: 'carousel', templateId: design.id, name: 'Uji', status: 'draft', config: { imageMode: design.mode, ...design.config } };
      const app = mount(CarouselEditor as any, { target, context, props: { ...props, data: { content: { id: 'fixture', title: 'Uji' }, outputs: [output], captions: [], metadata: [], assets: [image], slides }, output } });
      const found: Record<string, string> = {};
      for (const [index, slide] of slides.entries()) {
        if (index) { document.querySelector<HTMLElement>('.carousel-slide-select[aria-label="Pilih halaman ' + (index + 1) + '"]')?.click(); await wait(40); }
        found[slide.templateSlideType] = await read();
      }
      await unmount(app); return found;
    };
    (window as any).reel = async (design: any) => {
      const app = mount(CanvaEditor as any, { target, context, props: { ...props, content: { id: 'fixture', title: 'Uji' }, output: { id: 'out', type: 'video', templateId: design.id, config: { headline: 'Judul', category: 'UJI', source: 'Uji', mediaAssetId: 'video', ...design.config } }, assets: [video, image] } });
      const found = { reel: await read() };
      await unmount(app); return found;
    };
    (window as any).ready = true;
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `${NAME}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const loose: string[] = [], empty: string[] = [], errors: string[] = [];
  try {
    const url = `http://127.0.0.1:${PORT}/${NAME}.html`;
    for (let attempt = 0; attempt < 80; attempt++) { try { if ((await fetch(url)).ok) break; } catch {} await Bun.sleep(500); }
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.route("**/api/**", (route: any) => route.request().url().includes("/api/storage/") ? route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>' }) : route.fulfill({ json: {} }));
    const half = async (kind: "photo" | "reel", designs: any[]) => {
      const page = await context.newPage();
      page.on("pageerror", (error: Error) => errors.push(error.message));
      await page.goto(url, { timeout: 40_000 });
      await page.waitForFunction(() => (window as any).ready, undefined, { timeout: 60_000 });
      for (const design of designs) {
        const found: Record<string, string> = await page.evaluate(([name, value]: [string, any]) => (window as any)[name](value), [kind, design]);
        for (const [type, tasks] of Object.entries(found)) {
          if (!tasks) empty.push(`${design.id} (${type})`);
          if (tasks.split(" ").includes("lainnya")) loose.push(`${design.id} (${type})`);
        }
      }
    };
    await half("photo", PHOTOS);
    await half("reel", REELS);
  } finally {
    await browser.close(); server.kill();
    for (const file of files) await unlink(file).catch(() => {});
  }
  expect({ loose, empty, errors: [...new Set(errors)] }).toEqual({ loose: [], empty: [], errors: [] });
}, 240_000);
