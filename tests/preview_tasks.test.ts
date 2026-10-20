import { describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { taskForPart, isEditorTaskId } from "../apps/web/src/lib/editor-tasks";
import { PREVIEW_TASK_MESSAGE, withPreviewTasks } from "../apps/web/src/lib/preview-tasks";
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
});
