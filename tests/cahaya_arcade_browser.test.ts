import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { getBuiltInTemplateDefaults, normalizeBrand, renderImageSlideHtml } from "../packages/template-engine/src";

// Real layout in Chromium (no Vite, no database): long texts shrink and never cover the bottom line.
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");
let browser: any, page: any;
beforeAll(async () => { browser = await chromium.launch({ args: ["--no-sandbox"] }); page = await browser.newPage({ viewport: { width: 1080, height: 1440 } }); }, 60_000);
afterAll(async () => { await browser?.close(); });

const LONG = "Pengembang resmi mengumumkan **penundaan** perilisan permainan peran terbesarnya sampai pertengahan tahun depan karena pengujian belum selesai";
const BODY = "Menurut keterangan resmi studio, tim butuh waktu lebih lama untuk merapikan pertempuran, terjemahan, dan performa di konsol lama. Tanggal baru diumumkan di acara musim panas.";
const SOURCE = "Keterangan resmi studio pengembang dan penerbit, 12 Desember 2026, lewat situs berita game internasional";

async function boxes(templateId: string, slideType: string, content: Record<string, any>, style: Record<string, any> = {}) {
  const defaults = getBuiltInTemplateDefaults(templateId) as Record<string, any>;
  await page.setContent(renderImageSlideHtml({
    design: templateId.includes("arcade") ? "arcade" : "cahaya", slideType, content, images: {}, brand: normalizeBrand({}, "Contoh"),
    style: { ...defaults, ...defaults.editorialStyle, ...style }, slideNumber: 2, slideCount: 5, itemNumber: 1,
  }));
  await page.waitForFunction(() => document.body.dataset.layoutReady === "true");
  return await page.evaluate(() => {
    const box = (element: Element) => { const r = element.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) }; };
    return { texts: [...document.querySelectorAll(".hl, .isi:not([data-fit]), .angka span, .dialog")].map(box), footer: [...document.querySelectorAll(".kaki span")].filter((span) => span.textContent).map(box) };
  }) as { texts: Array<{ top: number; bottom: number; left: number; right: number }>; footer: Array<{ top: number; bottom: number; left: number; right: number }> };
}

const PAGES: Array<[string, string, string, Record<string, any>, Record<string, any>?]> = [
  ["Berita", "tmpl_cahaya_berita", "cover", { title: LONG, subtitle: "Judul karya yang sangat panjang: bagian kedua dari trilogi besar", source: SOURCE }],
  ["Berita Kaca", "tmpl_cahaya_berita_kaca", "cover", { title: LONG, subtitle: "Judul karya yang sangat panjang: bagian kedua", source: SOURCE }],
  // What Bedah may fill at most: a 28-letter date and 44 letters of platforms.
  ["Berita Kaca, tanggal dan platform", "tmpl_cahaya_berita_kaca", "cover", { title: "Judul Game VII\nBagian Kedua", subtitle: "Pertengahan September 2027", source: "Switch 2, PS5, Xbox Series X|S, PC, dan Mac" }],
  ["kaca bawah", "tmpl_cahaya_kyc", "textImage", { heading: LONG, body: BODY, source: SOURCE }, { chPage: "bawah" }],
  ["kaca atas", "tmpl_cahaya_kyc", "textImage", { heading: LONG, body: BODY, source: SOURCE }, { chPage: "atas" }],
  ["angka", "tmpl_cahaya_kyc", "textImage", { heading: LONG, body: BODY, nkNumber: "1.250.000", source: SOURCE }, { chPage: "angka" }],
  ["Arcade", "tmpl_arcade_berita", "cover", { title: LONG, subtitle: "Judul karya yang sangat panjang", badge: "Pengumuman acara tahunan 2026", source: SOURCE }],
];

describe("long texts", () => {
  for (const [name, templateId, slideType, content, style] of PAGES) {
    test(`${name}: every text stays on the page and above the bottom line`, async () => {
      const { texts, footer } = await boxes(templateId, slideType, content, style);
      expect(footer.length).toBeGreaterThan(0);
      const line = Math.min(...footer.map((box) => box.top));
      for (const box of texts) expect(box.bottom).toBeLessThanOrEqual(line);
      for (const box of [...texts, ...footer]) { expect(box.left).toBeGreaterThanOrEqual(0); expect(box.right).toBeLessThanOrEqual(1080); expect(box.bottom).toBeLessThanOrEqual(1440); }
    }, 30_000);
  }
});
