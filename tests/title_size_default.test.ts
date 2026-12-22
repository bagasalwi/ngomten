import { expect, test } from "bun:test";
import { CLASSIC_PAGE_TYPES, defaultTitleSize, renderImageSlideHtml } from "../packages/template-engine/src";

/** The editor's size slider starts at the size the design draws while none is stored: the same document either way. */
const DESIGNS = ["classic", "spotlight", "cinema", "notes", "news-poster", "single-image", "quote-card", "tweet-card", "fact-card", "news-new"];
const content = { title: "Cerita di balik layar", heading: "Cerita di balik layar", quote: "Cerita di balik layar", body: "Isi", badge: "FILM", source: "Uji", facts: "Satu\nDua", pageLayout: true };
const html = (design: string, slideType: string, headline: Record<string, unknown>) => renderImageSlideHtml({ design, slideType, content, images: {}, style: { headline } } as any);

for (const design of DESIGNS) {
  test(`${design}: the default title size is the one drawn`, () => {
    for (const slideType of ["cover", "textImage", ...CLASSIC_PAGE_TYPES]) {
      const size = defaultTitleSize(design, slideType, true)!;
      expect([slideType, size > 0]).toEqual([slideType, true]);
      expect([slideType, html(design, slideType, { fontSize: size }) === html(design, slideType, {})]).toEqual([slideType, true]);
      expect([slideType, html(design, slideType, { fontSize: size + 4 }) === html(design, slideType, {})]).toEqual([slideType, false]);
    }
  });
}

test("designs that draw their own titles have no default here", () => {
  for (const design of ["bincang", "stiker", "clean", "cahaya", "arcade", "layers", "ranking-list"]) expect(defaultTitleSize(design, "cover")).toBeUndefined();
});
