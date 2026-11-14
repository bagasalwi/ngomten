import { describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { taskForPart, isEditorTaskId } from "../apps/web/src/lib/editor-tasks";
import { PREVIEW_TASK_MESSAGE, withPreviewTasks } from "../apps/web/src/lib/preview-tasks";
import { EMPTY_BRAND, brandRenderAssets, normalizeLayerDoc, renderLayersHtml, renderReelsCardHtml, resolveReelsCard } from "../packages/template-engine/src";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

describe("click in the preview opens the panel task", () => {
  test("parts of the reel editors map to rail tasks", () => {
    expect(taskForPart("headline")).toBe("judul");
    expect(taskForPart("badge")).toBe("kategori");
    expect(taskForPart("source")).toBe("sumber");
    expect(taskForPart("lyrics")).toBe("lirik");
    expect(taskForPart("frameB")).toBe("media");
    expect(taskForPart("card")).toBe("kartu");
    // Unknown ids fall back to the part's label as a field group.
    expect(taskForPart("x", "Judul lagu")).toBe("judul");
    expect(taskForPart("x", "Kredit")).toBe("sumber");
    expect(taskForPart("x", "Apa saja")).toBeUndefined();
    expect(isEditorTaskId("logo")).toBe(true);
    expect(isEditorTaskId("lainnya")).toBe(false);
  });

  test("the frame script posts the innermost element's task, never for image slots", async () => {
    const html = withPreviewTasks(`<!doctype html><html><head><title>t</title></head><body>
      <div class="brand"><img class="brand" alt="logo" width="40" height="20"></div>
      <section class="copy"><div class="editorial-category-row"><span>KULTUR</span></div><h1>Judul <strong>tebal</strong></h1><p class="summary">Ringkas</p><p class="source">© Sumber</p></section>
      <div class="photo" data-slot="slides.a.image" style="width:50px;height:50px">foto</div>
      <div class="mk-footer">@akun</div></body></html>`);
    expect(html).toContain("data-preview-tasks");
    const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
    try {
      const page = await browser.newPage();
      await page.setContent(`<iframe id="f" sandbox="allow-scripts" style="width:400px;height:500px"></iframe>`);
      await page.evaluate(([doc, type]: [string, string]) => {
        (window as any).got = [];
        addEventListener("message", (e) => { if (e.data?.type === type) (window as any).got.push(`${e.data.task}:${e.data.layer}`); });
        (document.getElementById("f") as HTMLIFrameElement).srcdoc = doc;
      }, [html, PREVIEW_TASK_MESSAGE]);
      const frame = page.frameLocator("#f");
      for (const sel of ["strong", ".editorial-category-row span", ".summary", ".source", "img.brand", ".photo", ".mk-footer"]) await frame.locator(sel).first().click();
      await page.waitForTimeout(200);
      expect(await page.evaluate(() => (window as any).got)).toEqual(["judul", "kategori", "teks", "sumber", "logo", "footer"]);
    } finally {
      await browser.close();
    }
  });
  test("reels frames: a click opens the part drawn under the pointer (title in the card → Judul)", async () => {
    // taskAtPoint runs in the page: bundle it for the browser.
    const entry = `${import.meta.dir}/.preview-tasks-entry.tmp.ts`;
    await Bun.write(entry, `import { taskAtPoint } from "../apps/web/src/lib/preview-tasks"; (globalThis as any).taskAtPoint = taskAtPoint;`);
    let bundle = "";
    try {
      const built = await Bun.build({ entrypoints: [entry], target: "browser", format: "iife", tsconfig: "apps/web/tsconfig.json" } as any);
      expect(built.success).toBe(true);
      bundle = await built.outputs[0].text();
    } finally {
      await Bun.file(entry).delete?.();
    }
    const brand = { ...EMPTY_BRAND, instagram: "mokultur" };
    const config = resolveReelsCard({ headline: "Judul kartu", category: "Anime", subtitle: "Subjudul", showSubtitle: true, source: "© Studio", showSource: true, footerType: "text", watermark: "@mokultur" }, brand);
    const html = renderReelsCardHtml(config, "all", brandRenderAssets(brand), { hitTargets: true });
    expect(html).toContain('data-preview-task="judul"');
    expect(renderReelsCardHtml(config, "all", brandRenderAssets(brand))).not.toContain("data-preview-task");
    const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
    try {
      const page = await browser.newPage({ viewport: { width: 500, height: 800 } });
      // As in the editor: a 1080 × 1920 frame scaled to a third, no script inside.
      await page.setContent(`<div style="position:absolute;left:20px;top:10px;width:1080px;height:1920px;transform:scale(.3333333333);transform-origin:top left"><iframe id="f" sandbox="allow-same-origin" style="width:1080px;height:1920px;border:0;pointer-events:none"></iframe></div>`);
      await page.addScriptTag({ content: bundle });
      await page.evaluate((doc: string) => new Promise<void>((done) => { const f = document.getElementById("f") as HTMLIFrameElement; f.onload = () => done(); f.srcdoc = doc; }), html);
      const at = (task: string) => page.evaluate((name: string) => {
        const f = document.getElementById("f") as HTMLIFrameElement;
        const el = f.contentDocument!.querySelector(`[data-preview-task="${name}"]`) || f.contentDocument!.getElementById(name);
        const r = el!.getBoundingClientRect(), fr = f.getBoundingClientRect(), k = fr.width / f.offsetWidth;
        return (window as any).taskAtPoint([f], fr.left + (r.left + Math.min(8, r.width / 2)) * k, fr.top + (r.top + r.height / 2) * k);
      }, task);
      expect(await at("judul")).toBe("judul");
      expect(await at("kategori")).toBe("kategori");
      expect(await at("teks")).toBe("teks");
      expect(await at("sumber")).toBe("sumber");
      expect(await at("footer")).toBe("footer");
      // The card's padding (mid left; the corners are rounded) is the card (Kartu); an empty spot is nothing.
      expect(await page.evaluate(() => {
        const f = document.getElementById("f") as HTMLIFrameElement, card = f.contentDocument!.getElementById("reels-card")!;
        const r = card.getBoundingClientRect(), fr = f.getBoundingClientRect(), k = fr.width / f.offsetWidth;
        return [(window as any).taskAtPoint([f], fr.left + (r.left + 6) * k, fr.top + (r.top + r.height / 2) * k), (window as any).taskAtPoint([f], fr.left + 5, fr.top + 5)];
      })).toEqual(["kartu", null]);
    } finally {
      await browser.close();
    }
  });

  test("layers reel: the top frame opens the bound layers' panels, layers under the video included", async () => {
    const parsed = normalizeLayerDoc({ version: 1, format: "9:16", background: "#111111", layers: [
      { id: "title", type: "text", bind: "title", x: 80, y: 120, w: 900, h: 200 },
      { id: "video", type: "video", x: 0, y: 500, w: 1080, h: 800 },
      { id: "badge", type: "badge", x: 80, y: 1400, w: 600, h: 80 },
      { id: "free", type: "text", text: "Teks desain", x: 80, y: 1600, w: 900, h: 100 },
    ] });
    if (!("doc" in parsed)) throw new Error("bad doc");
    const input = { doc: parsed.doc, part: "over" as const, content: { title: "Judul", badge: "Anime" }, images: {} };
    const plain = renderLayersHtml(input);
    expect(plain).not.toContain("data-preview-task");
    const over = renderLayersHtml({ ...input, hitTargets: true });
    // Stand-ins for the title (under the video) and the video box come first, then the badge.
    expect(over.indexOf('data-preview-task="judul"')).toBeLessThan(over.indexOf('data-preview-task="media"'));
    expect(over.indexOf('data-preview-task="media"')).toBeLessThan(over.indexOf('data-preview-task="kategori"'));
    // A stand-in names its layer, so a click selects that element (its controls open in the panel).
    expect(over).toContain('<div class="ly" data-layer="title" data-preview-task="judul"');
    const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
    try {
      const page = await browser.newPage({ viewport: { width: 400, height: 760 } });
      await page.setContent(`<iframe id="f" sandbox="allow-scripts" style="width:360px;height:640px;border:0"></iframe>`);
      await page.evaluate(([doc, type]: [string, string]) => {
        (window as any).got = [];
        addEventListener("message", (e) => { if (e.data?.type === type) (window as any).got.push(`${e.data.task}:${e.data.layer}`); });
        (document.getElementById("f") as HTMLIFrameElement).srcdoc = doc;
      }, [withPreviewTasks(over), PREVIEW_TASK_MESSAGE]);
      await page.waitForTimeout(300);
      // Export px → the 360 px frame (a third): the title, the video box, the badge, the free text.
      for (const [x, y] of [[300, 200], [540, 900], [200, 1440], [300, 1650]]) await page.mouse.click(x / 3, y / 3);
      await page.waitForTimeout(200);
      // Each click names the panel and the layer; a free text of the design opens Teks lain.
      expect(await page.evaluate(() => (window as any).got)).toEqual(["judul:title", "media:video", "kategori:badge", "teks:free"]);
    } finally {
      await browser.close();
    }
  });
});
