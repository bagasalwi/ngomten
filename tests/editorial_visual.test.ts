import { expect, test } from "bun:test";
import { createRequire } from "node:module";
const { chromium } = createRequire(new URL("../apps/image-renderer/package.json", import.meta.url))("playwright");
import { readFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderEditorialHtml, renderMokulturNewsNewHtml, getEditorialLayout, type EditorialDesign } from "../packages/template-engine/src";

test("reference templates capture at full size and preview scale without headline overflow", async () => {
  let browser: any;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
  } catch (error) {
    console.warn("Skipping visual capture: Chrome is unavailable in this sandbox.");
    return;
  }
  const directory = await mkdtemp(join(tmpdir(), "mokusocial-editorial-"));
  const png = async (file: string) => `data:image/png;base64,${(await readFile(file)).toString('base64')}`;
  const logoUrl = await png("apps/web/static/logos/logo-mokultur.png");
  const footerUrl = await png("apps/web/static/logos/footer-mokultur.png");
  const imageUrl = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#426575"/><circle cx="600" cy="350" r="190" fill="#efbc88"/><path d="M200 900Q220 520 600 540Q980 520 1000 900" fill="#172b41"/></svg>').toString('base64')}`;
  try {
    for (const design of ["classic", "spotlight", "pop-culture-spotlight", "culture-collage"] as EditorialDesign[]) {
      const layout = getEditorialLayout(design, true);
      const input = { design, logoUrl, footerUrl, imageUrl, secondaryImageUrl: design === 'classic' ? undefined : imageUrl,
        headline: design === 'classic' ? 'Cerita Seru **Britzone Fun Run 2026**, Lari 5K Bareng Komunitas, Ngobrol Santai, Dan Pulang Bawa Banyak Hadiah Keren' : reelHeadline(design),
        category: design === 'classic' ? 'Event, BZ Fun Run 2026' : 'Film, Pop culture', summary: design === 'pop-culture-spotlight' ? 'Rangkuman berita tampil di bawah headline dan tetap terbaca pada komposisi video.' : '', source: 'Foto: Instagram/fallontonight & Universal Pictures' };
      for (const width of [1080, 360]) {
        const page = await browser.newPage({ viewport: { width, height: layout.height * width / 1080 } });
        await page.setContent(renderEditorialHtml(input));
        await page.evaluate(async () => { await document.fonts.ready; await Promise.all(Array.from(document.images).map(img => img.decode())); });
        await page.waitForFunction(() => document.body.dataset.layoutReady === "true");
        const headline = await page.locator('.headline').evaluate(el => ({ height: el.clientHeight, scroll: el.scrollHeight }));
        expect(headline.scroll).toBeLessThanOrEqual(headline.height + 1);
        expect(await page.locator('.logo img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
        await page.screenshot({ path: join(directory, `${design}-${width}.png`) });
        await page.close();
      }
    }
    console.log(`Editorial visual samples: ${directory}`);
  } finally { await browser.close(); }
}, 60000);

function reelHeadline(design: EditorialDesign): string {
  return design === "pop-culture-spotlight"
    ? "Matt Damon Salah Mengartikan Gestur dari Tom Holland ketika Syuting Film The Odyssey dan Cerita di Balik Adegan Panjangnya Jadi Sorotan Penggemar"
    : "Potongan cerita budaya yang panjang tetap harus terbaca utuh di dalam komposisi video.";
}

test("image templates shrink media before reducing the headline and keep source below the title", async () => {
  let browser: any;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
  } catch {
    console.warn("Skipping adaptive visual capture: Chrome is unavailable in this sandbox.");
    return;
  }
  const imageUrl = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#426575"/></svg>').toString('base64')}`;
  const cases = [
    { id: "classic", maximum: 700, minimum: 490, html: (headline: string) => renderEditorialHtml({ design: "classic", headline, category: "Kultur", source: "Foto: sumber post", summary: "Ringkasan tambahan.", imageUrl, style: { headline: { fontSize: 66, autoFit: true } } }) },
    { id: "spotlight", maximum: 865, minimum: 606, html: (headline: string) => renderEditorialHtml({ design: "spotlight", headline, category: "Kultur", source: "Foto: sumber post", summary: "Ringkasan tambahan.", imageUrl, style: { headline: { fontSize: 66, autoFit: true } } }) },
    { id: "news-new", maximum: 783, minimum: 548, html: (headline: string) => renderMokulturNewsNewHtml({ headline, highlight: "News", source: "Foto: sumber post", summary: "Ringkasan tambahan.", images: [{ url: imageUrl }], style: { headline: { fontSize: 60, autoFit: true } } }) },
  ];
  try {
    for (const sample of cases) {
      const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
      const metrics = async (headline: string) => {
        await page.setContent(sample.html(headline));
        await page.waitForFunction(() => document.body.dataset.layoutReady === "true");
        return page.evaluate(() => {
          const copy = document.querySelector("[data-adaptive-copy]") as HTMLElement;
          const title = document.querySelector("[data-adaptive-headline]") as HTMLElement;
          const media = document.querySelector("[data-adaptive-media]") as HTMLElement;
          const children = Array.from(copy.children);
          return {
            mediaHeight: media.clientHeight,
            fontSize: parseFloat(getComputedStyle(title).fontSize),
            overflow: copy.scrollHeight - copy.clientHeight,
            titleIndex: children.indexOf(title),
            sourceIndex: children.findIndex((node) => node.classList.contains("source")),
            summaryIndex: children.findIndex((node) => node.classList.contains("summary")),
          };
        });
      };
      const short = await metrics("Judul singkat");
      const long = await metrics("Judul sangat panjang ".repeat(24));
      expect(short.mediaHeight).toBeGreaterThanOrEqual(sample.maximum - 5);
      expect(long.mediaHeight).toBeGreaterThanOrEqual(sample.minimum - 5);
      expect(long.mediaHeight).toBeLessThan(short.mediaHeight);
      expect(long.fontSize).toBeLessThan(short.fontSize);
      expect(long.overflow).toBeLessThanOrEqual(1);
      expect(long.sourceIndex).toBe(long.titleIndex + 1);
      expect(long.summaryIndex).toBe(long.sourceIndex + 1);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 30000);
