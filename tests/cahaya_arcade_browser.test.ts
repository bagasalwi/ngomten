import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { ARCADE_TEMPLATES, CAHAYA_TEMPLATES, familyPageEditor, familyTemplate, getBuiltInTemplateDefaults, normalizeBrand, pageContext, renderImageSlideHtml } from "../packages/template-engine/src";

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

/** The longest a person or the AI is expected to write in each field; one line that may not break is the hard case. */
function longContent(templateId: string, slideType: string, style: Record<string, any>): Record<string, any> {
  const template = familyTemplate(templateId)!, { design, layout } = template, { rows } = familyPageEditor(template, slideType, style);
  const name = "Judul karya bagian kedua: kembalinya raja", date = "Pertengahan September 2027", number = style.chPage === "angka" || style.arPage === "data" ? "82,5%" : "12";
  const label = { "arcade:versus": "Nama petarung", "arcade:polling": "Judul game yang lumayan", "arcade:hottake": "Setuju banget", "arcade:ulasan": "Desain level", "arcade:rilis": "Nintendo Switch 2" }[`${design}:${layout}` as string] || "Bab kedua tayang di bioskop";
  const value = (i: number) => (rows!.sign ? (i % 2 ? "-" : "+") : !rows!.value ? "" : layout === "versus" ? "75" : layout === "ulasan" ? "8,5" : String(2021 + i));
  return {
    title: "Kreator lama dipastikan **kembali** menggarap musim terakhir serial yang ditunggu penggemar", subtitle: name, badge: "Acara penghargaan game tahunan", source: "Situs berita hiburan internasional",
    heading: "Kenapa penonton lama kembali lagi", body: style.chPage === "tanggal" ? date : BODY, cta: "Ikuti kami buat bedah budaya pop lain tiap minggu", handle: "@kabarin.id\n@kabarinbanget", nkNumber: number, nkExtra: `Rilis ${date}`,
    ...(rows ? { stats: Array.from({ length: rows.max }, (_, i) => ({ value: value(i), label })) } : {}),
    ...(["tanggal", "rilis"].includes(layout) ? { title: name, subtitle: date } : {}),
    ...(["kyc", "daftar", "stage"].includes(layout) ? { badge: "128" } : {}),
    ...(layout === "kaca" ? { subtitle: date } : {}),
    ...(layout === "ulasan" ? { title: name, nkNumber: "8,5", subtitle: "Musim yang akhirnya pantas ditunggu bertahun-tahun" } : {}),
    ...(layout === "hottake" && design === "arcade" ? { subtitle: "Raja iblis terakhir", nkExtra: "Bos paling akhir" } : {}),
    ...(layout === "tanya" ? { subtitle: "@akun.panjang.sekali nanya:", source: "Geser, ini jawabannya." } : {}),
    ...(layout === "duka" ? { title: "Nama tokoh yang cukup panjang", subtitle: "1950 – 2026" } : {}),
    ...(layout === "stage" && slideType === "cover" ? { subtitle: "Geser untuk mulai main" } : {}),
    ...(layout === "stage" && slideType === "closing" ? { source: "" } : {}),
    ...(layout === "reels" ? { subtitle: "Mulai petualangan" } : {}),
  };
}

describe("every layout holds its longest texts", () => {
  for (const { id, name, modes, dimensions } of [...CAHAYA_TEMPLATES, ...ARCADE_TEMPLATES]) {
    test(name, async () => {
      const defaults = getBuiltInTemplateDefaults(id) as Record<string, any>, base = { ...defaults, ...defaults.editorialStyle }, template = familyTemplate(id)!;
      const arrangements = modes[0] === "carousel" ? familyPageEditor(template, "textImage", base).pages : null;
      // A carousel with every arrangement twice: a list may stand on any page.
      const items = modes[0] === "carousel" ? (arrangements ? arrangements.options.map((option) => ({ [arrangements.key]: option.id })) : [{}]) : [];
      const pages = [["cover", {}], ...[...items, ...items].map((patch) => ["textImage", patch]), ...(items.length ? [["closing", {}]] : [])] as Array<[string, Record<string, any>]>;
      const slides = pages.map(([templateSlideType, patch]) => ({ templateSlideType, styleOverrides: patch, content: longContent(id, templateSlideType, { ...base, ...patch }) }));
      await page.setViewportSize({ width: 1080, height: dimensions.height });
      const wrong: Record<string, string[]> = {};
      for (const [index, slide] of slides.entries()) {
        const style = { ...base, ...slide.styleOverrides };
        await page.setContent(renderImageSlideHtml({ design: template.design, slideType: slide.templateSlideType, images: {}, brand: normalizeBrand({ instagram: "@kabarin" }, "Contoh"), style, slideNumber: index + 1, slideCount: slides.length, ...pageContext(template.design, slides, index, base) }));
        await page.waitForFunction(() => document.body.dataset.layoutReady === "true");
        const found: string[] = await page.evaluate(() => {
          const blocks = new Set<Element>(), walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          while (walker.nextNode()) {
            const parent = walker.currentNode.parentElement!;
            if (walker.currentNode.textContent!.trim() && !parent.closest("script, style, [aria-hidden=true]")) blocks.add(parent.closest("h1, p, small, .kaki span, [data-fit]") || parent);
          }
          const items = [...blocks].map((element) => { const range = document.createRange(); range.selectNodeContents(element); return { element, name: `${element.tagName}.${element.className}`, r: range.getBoundingClientRect() }; });
          const bad = items.filter(({ r }) => r.width && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)).map((item) => `outside: ${item.name}`);
          items.forEach((a, i) => items.slice(i + 1).forEach((b) => {
            if (a.element.contains(b.element) || b.element.contains(a.element)) return;
            const wide = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), high = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
            // Line boxes are higher than their letters.
            if (wide > 4 && high > 16) bad.push(`over each other: ${a.name} and ${b.name} (${Math.round(high)} px)`);
          }));
          return bad;
        });
        if (found.length) wrong[`${index + 1} ${slide.templateSlideType} ${Object.values(slide.styleOverrides).join("")}`] = found;
      }
      expect(wrong).toEqual({});
    }, 120_000);
  }
});
