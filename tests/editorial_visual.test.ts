import { expect, test } from "bun:test";
import { createRequire } from "node:module";
const { chromium } = createRequire(new URL("../apps/image-renderer/package.json", import.meta.url))("playwright");
import { readFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderEditorialHtml, getEditorialLayout, type EditorialDesign } from "../packages/template-engine/src";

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
        headline: design === 'classic' ? 'Cerita Seru **Britzone Fun Run 2026**, Lari 5K Bareng Komunitas, Ngobrol Santai, Dan Pulang Bawa Banyak Hadiah Keren' : 'Matt Damon Salah Mengartikan Gestur dari Tom Holland ketika Syuting Film *The Odyssey*',
        category: design === 'classic' ? 'Event, BZ Fun Run 2026' : 'Film, Pop culture', source: 'Foto: Instagram/fallontonight & Universal Pictures' };
      for (const width of [1080, 360]) {
        const page = await browser.newPage({ viewport: { width, height: layout.height * width / 1080 } });
        await page.setContent(renderEditorialHtml(input));
        await page.evaluate(async () => { await document.fonts.ready; await Promise.all(Array.from(document.images).map(img => img.decode())); });
        const headline = await page.locator('.headline').evaluate(el => ({ height: el.clientHeight, scroll: el.scrollHeight }));
        expect(headline.scroll).toBeLessThanOrEqual(headline.height + 1);
        expect(await page.locator('.logo img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
        await page.screenshot({ path: join(directory, `${design}-${width}.png`) });
        await page.close();
      }
    }
    console.log(`Editorial visual samples: ${directory}`);
  } finally { await browser.close(); }
}, 30000);
