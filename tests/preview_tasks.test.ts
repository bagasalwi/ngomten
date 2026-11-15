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
        addEventListener("message", (e) => { if (e.data?.type === type) (window as any).got.push(e.data.task); });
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

describe("a double click on a text of the preview asks for typing in place", () => {
  test("a sandboxed frame reports the text, where it is and how it is set", async () => {
    const html = withPreviewTasks(`<!doctype html><html><head><title>t</title><style>body{margin:0}h1{margin:20px 0 0 30px;width:200px;font:700 40px/1.1 Arial;color:rgb(255,255,255);text-transform:uppercase;text-align:center}</style></head><body>
      <h1>Judul <strong>tebal</strong></h1><div class="mk-footer">@akun</div></body></html>`);
    const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
    try {
      const page = await browser.newPage();
      await page.setContent(`<iframe id="f" sandbox="allow-scripts" style="width:400px;height:300px;border:0"></iframe>`);
      await page.evaluate(([doc, type]: [string, string]) => {
        (window as any).got = [];
        addEventListener("message", (e) => { if (e.data?.type === type && e.data.edit) (window as any).got.push({ task: e.data.task, ...e.data.edit }); });
        (document.getElementById("f") as HTMLIFrameElement).srcdoc = doc;
      }, [html, PREVIEW_TASK_MESSAGE]);
      const frame = page.frameLocator("#f");
      await frame.locator("strong").dblclick();
      await frame.locator(".mk-footer").dblclick();
      await page.waitForTimeout(200);
      const got = await page.evaluate(() => (window as any).got);
      // The footer is not a text to type in, but the frame only reports; the page decides (inlineTargetFromFrame).
      expect(got.map((g: any) => g.task)).toEqual(["judul", "footer"]);
      expect(got[0]).toMatchObject({ text: "JUDUL TEBAL", left: 30, top: 20, width: 200, fontSize: 40, fontWeight: "700", color: "rgb(255, 255, 255)", textAlign: "center", uppercase: true });
      expect(got[0].lineHeight).toBeCloseTo(44, 0);
    } finally {
      await browser.close();
    }
  });

  test("a wrapper around the text reports the look of the text inside it, not its own", async () => {
    const html = withPreviewTasks(`<!doctype html><html><head><title>t</title><style>body{margin:0;font:400 16px Georgia;color:rgb(0,0,0)}</style></head><body>
      <div class="editorial-category-row" style="width:300px;padding:10px"><span style="display:inline-block;font:800 20px Arial;color:rgb(20,20,20);letter-spacing:2px;text-transform:uppercase">Anime</span><span style="font:800 20px Arial">Film</span></div>
      <div class="source" data-preview-task="sumber" style="width:200px;height:30px"></div></body></html>`);
    const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
    try {
      const page = await browser.newPage();
      await page.setContent(`<iframe id="f" sandbox="allow-scripts" style="width:400px;height:300px;border:0"></iframe>`);
      await page.evaluate(([doc, type]: [string, string]) => {
        (window as any).got = [];
        addEventListener("message", (e) => { if (e.data?.type === type && e.data.edit) (window as any).got.push({ task: e.data.task, ...e.data.edit }); });
        (document.getElementById("f") as HTMLIFrameElement).srcdoc = doc;
      }, [html, PREVIEW_TASK_MESSAGE]);
      const frame = page.frameLocator("#f");
      // On the row's padding (the wrapper itself), and on a box that holds no text at all.
      await frame.locator(".editorial-category-row").dblclick({ position: { x: 4, y: 4 } });
      await frame.locator(".source").dblclick();
      await page.waitForTimeout(200);
      const got = await page.evaluate(() => (window as any).got);
      expect(got[0]).toMatchObject({ task: "kategori", fontSize: 20, fontWeight: "800", color: "rgb(20, 20, 20)", letterSpacing: 2, uppercase: true, width: 320 });
      // A box without text still reports (the page opens the task's own field), with the box's own look.
      expect(got[1]).toMatchObject({ task: "sumber", text: "", width: 200, height: 30 });
    } finally {
      await browser.close();
    }
  });

  test("a decorative mark is not the text: a double click on it opens the quote it belongs to, in the quote's look", async () => {
    const html = withPreviewTasks(`<!doctype html><html><head><title>t</title><style>body{margin:0;font:400 16px Georgia}</style></head><body>
      <div id="rq-text" style="width:300px"><div id="rq-mark" style="font:900 80px Georgia;line-height:1">“</div><p id="rq-quote" style="margin:0;font:500 18px Arial;color:rgb(250,250,250)">Kutipan yang <b>diuji</b></p></div></body></html>`);
    const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
    try {
      const page = await browser.newPage();
      await page.setContent(`<iframe id="f" sandbox="allow-scripts" style="width:400px;height:300px;border:0"></iframe>`);
      await page.evaluate(([doc, type]: [string, string]) => {
        (window as any).got = [];
        addEventListener("message", (e) => { if (e.data?.type === type && e.data.edit) (window as any).got.push({ task: e.data.task, ...e.data.edit }); });
        (document.getElementById("f") as HTMLIFrameElement).srcdoc = doc;
      }, [html, PREVIEW_TASK_MESSAGE]);
      await page.frameLocator("#f").locator("#rq-mark").dblclick();
      await page.waitForTimeout(200);
      const got = await page.evaluate(() => (window as any).got);
      expect(got.length).toBe(1);
      expect(got[0].text).toContain("Kutipan yang diuji");
      expect(got[0]).toMatchObject({ task: "teks", fontSize: 18, fontWeight: "500", color: "rgb(250, 250, 250)", width: 300 });
    } finally {
      await browser.close();
    }
  });

  test("reels frames: the second press of a double click on the card's title sends the text in page pixels; one press does not", async () => {
    const entry = `${import.meta.dir}/.preview-tasks-inline.tmp.ts`;
    await Bun.write(entry, `import { requestTaskAt } from "../apps/web/src/lib/preview-tasks"; (globalThis as any).requestTaskAt = requestTaskAt;`);
    let bundle = "";
    try {
      const built = await Bun.build({ entrypoints: [entry], target: "browser", format: "iife", tsconfig: "apps/web/tsconfig.json" } as any);
      expect(built.success).toBe(true);
      bundle = await built.outputs[0].text();
    } finally {
      await Bun.file(entry).delete?.();
    }
    const brand = { ...EMPTY_BRAND, instagram: "mokultur" };
    const config = resolveReelsCard({ headline: "Judul kartu", category: "Anime", source: "© Studio", showSource: true, footerType: "text", watermark: "@mokultur" }, brand);
    const html = renderReelsCardHtml(config, "all", brandRenderAssets(brand), { hitTargets: true });
    const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
    try {
      const page = await browser.newPage({ viewport: { width: 500, height: 800 } });
      await page.setContent(`<div id="stage" style="position:absolute;left:20px;top:10px;width:1080px;height:1920px;transform:scale(.3333333333);transform-origin:top left"><iframe id="f" sandbox="allow-same-origin" style="width:1080px;height:1920px;border:0"></iframe></div>`);
      await page.addScriptTag({ content: bundle });
      await page.evaluate((doc: string) => new Promise<void>((done) => { const f = document.getElementById("f") as HTMLIFrameElement; f.onload = () => done(); f.srcdoc = doc; }), html);
      const result = await page.evaluate(async () => {
        const stage = document.getElementById("stage")!, f = document.getElementById("f") as HTMLIFrameElement;
        const events: any[] = [];
        stage.addEventListener("studio-inline-edit", (e) => { const d = (e as CustomEvent).detail; events.push({ task: d.task, text: d.text, left: d.left, top: d.top, width: d.width, fontSize: d.fontSize, again: !!d.read?.() }); });
        const title = f.contentDocument!.querySelector('[data-preview-task="judul"]') as HTMLElement;
        const r = title.getBoundingClientRect(), fr = f.getBoundingClientRect(), k = fr.width / f.offsetWidth;
        const point = { clientX: fr.left + (r.left + r.width / 2) * k, clientY: fr.top + (r.top + r.height / 2) * k };
        const press = (window as any).requestTaskAt;
        press(stage, [f], point, "card");
        const afterOne = events.length;
        press(stage, [f], point, "card");
        // A third press starts over: it is a single press again.
        press(stage, [f], point, "card");
        // The footer is not a text to type in.
        const footer = f.contentDocument!.querySelector('[data-preview-task="footer"]') as HTMLElement, fr2 = footer.getBoundingClientRect();
        const footPoint = { clientX: fr.left + (fr2.left + fr2.width / 2) * k, clientY: fr.top + (fr2.top + fr2.height / 2) * k };
        press(stage, [f], footPoint, "card"); press(stage, [f], footPoint, "card");
        // The category row is a wrapper: its chips carry the look.
        const row = f.contentDocument!.querySelector('[data-preview-task="kategori"]') as HTMLElement, rr = row.getBoundingClientRect();
        const rowPoint = { clientX: fr.left + (rr.left + 6) * k, clientY: fr.top + (rr.top + rr.height / 2) * k };
        const looks: any[] = [];
        stage.addEventListener("studio-inline-edit", (e) => { const d = (e as CustomEvent).detail; if (d.task === "kategori") looks.push({ weight: d.fontWeight, color: d.color, size: d.fontSize }); });
        press(stage, [f], rowPoint, "card"); press(stage, [f], rowPoint, "card");
        const own = (n: Element): Element | null => { if ([...n.childNodes].some((c) => c.nodeType === 3 && (c.nodeValue || "").trim())) return n; for (const c of n.children) { const d = own(c); if (d) return d; } return null; };
        const chip = own(row) as HTMLElement, cs = f.contentWindow!.getComputedStyle(chip), rs = f.contentWindow!.getComputedStyle(row);
        return { afterOne, events, looks, chip: { weight: cs.fontWeight, color: cs.color, size: parseFloat(cs.fontSize) * k, differs: cs.fontWeight !== rs.fontWeight || cs.color !== rs.color || cs.fontSize !== rs.fontSize, isRow: chip === row },
          expected: { left: fr.left + r.left * k, width: r.width * k, fontSize: parseFloat(getComputedStyle(title).fontSize) * k } };
      });
      expect(result.afterOne).toBe(0);
      // The title once (the third press and the footer open nothing), then the category row.
      expect(result.events.map((event: any) => event.task)).toEqual(["judul", "kategori"]);
      expect(result.events[0]).toMatchObject({ task: "judul", text: "Judul kartu", again: true });
      expect(result.events[0].left).toBeCloseTo(result.expected.left, 0);
      expect(result.events[0].width).toBeCloseTo(result.expected.width, 0);
      expect(result.events[0].fontSize).toBeCloseTo(result.expected.fontSize, 1);
      // The fixture must really have a chip that looks different from its row, or this proves nothing.
      expect(result.chip.isRow).toBe(false);
      expect(result.chip.differs).toBe(true);
      expect(result.looks.length).toBe(1);
      expect(result.looks[0]).toMatchObject({ weight: result.chip.weight, color: result.chip.color });
      expect(result.looks[0].size).toBeCloseTo(result.chip.size, 1);
    } finally {
      await browser.close();
    }
  });
});

describe("a pull on a part the template places", () => {
  test("the frame says which part was pulled, once per press; a click and an image slot say nothing", async () => {
    const html = withPreviewTasks(`<!doctype html><html><head><title>t</title><style>body{margin:0}h1{margin:20px 0 0 30px;width:300px;height:60px}.photo{width:300px;height:100px;margin:20px 0 0 30px;background:#ccc}</style></head><body>
      <h1 class="headline">Judul</h1><div class="photo" data-slot="main"></div></body></html>`);
    const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
    try {
      const page = await browser.newPage();
      await page.setContent(`<iframe id="f" sandbox="allow-scripts" style="position:absolute;left:0;top:0;width:400px;height:300px;border:0"></iframe>`);
      await page.evaluate(([doc, type]: [string, string]) => {
        (window as any).got = [];
        addEventListener("message", (e) => { if (e.data?.type === type) (window as any).got.push(e.data.locked ? `locked:${e.data.task}` : `click:${e.data.task}`); });
        (document.getElementById("f") as HTMLIFrameElement).srcdoc = doc;
      }, [html, PREVIEW_TASK_MESSAGE]);
      await page.frameLocator("#f").locator("h1").waitFor();
      // A press that travels far on the title: one note, however long the pull.
      await page.mouse.move(60, 40);
      await page.mouse.down();
      await page.mouse.move(100, 44, { steps: 4 });
      await page.mouse.move(200, 48, { steps: 4 });
      await page.mouse.up();
      // A click with a wobble of a few pixels is a click.
      await page.mouse.move(60, 40);
      await page.mouse.down();
      await page.mouse.move(63, 41);
      await page.mouse.up();
      // A pull on an image slot is the slot's own business.
      await page.mouse.move(60, 150);
      await page.mouse.down();
      await page.mouse.move(200, 160, { steps: 4 });
      await page.mouse.up();
      await page.waitForTimeout(200);
      const got: string[] = await page.evaluate(() => (window as any).got);
      expect(got.filter((item) => item.startsWith("locked:"))).toEqual(["locked:judul"]);
      expect(got.filter((item) => item === "click:judul").length).toBeGreaterThanOrEqual(1);
    } finally {
      await browser.close();
    }
  });
});
