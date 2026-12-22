import { expect, test } from "bun:test";
import {
  ARCADE_PAGES, ARCADE_TEMPLATES, CAHAYA_PAGES, CAHAYA_TEMPLATES, CLASSIC_PAGE_TYPES, arcadeTextDefaults, cahayaTextDefaults, defaultTitleSize, getBuiltInTemplateDefaults, renderImageSlideHtml,
} from "../packages/template-engine/src";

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

/** Cahaya and Arcade: every page's text panel starts at the title size and face the page draws. */
const pagesOf = (id: string, modes: readonly string[], pages: readonly { id: string }[], key: string): Array<[string, Record<string, unknown>]> =>
  modes[0] === "single" ? [["cover", {}]] : [["cover", {}], ...pages.map((page): [string, Record<string, unknown>] => ["textImage", { [key]: page.id }]), ["closing", {}]];
const drawn = (design: string, id: string, slideType: string, extra: Record<string, unknown>) => {
  const d = getBuiltInTemplateDefaults(id) as any;
  const style = { ...d, ...d.editorialStyle, ...extra };
  const page = renderImageSlideHtml({ design, slideType, content: { title: "Judul", heading: "Judul", cta: "Judul", handle: "@akun", nkNumber: "8" }, images: { primary: "/a.jpg", secondary: "/b.jpg" }, style } as any);
  const inline = /class="hl headline[^"]*"[^>]*style="[^"]*font-size:calc\(var\(--k, 1\) \* ([\d.]+)cqw/.exec(page)?.[1];
  const ruled = [...page.matchAll(/\.hl\{[^}]*font-size:calc\(var\(--k, 1\) \* ([\d.]+)cqw/g)].at(-1)?.[1];
  return { style, size: Math.round(Number(inline ?? ruled) * 10.8), glass: /class="hl headline kaca-judul/.test(page) };
};
test("Cahaya and Arcade: the text panel starts at the drawn title size", () => {
  for (const template of CAHAYA_TEMPLATES) for (const [type, extra] of pagesOf(template.id, template.modes, CAHAYA_PAGES.filter((page) => page.layout === template.layout), "chPage")) {
    const page = drawn("cahaya", template.id, type, extra), defaults = cahayaTextDefaults(page.style, template.layout, type).headline;
    expect([template.id, type, extra, defaults.fontSize, defaults.fontWeight === 500]).toEqual([template.id, type, extra, page.size, page.glass]);
  }
  for (const template of ARCADE_TEMPLATES) for (const [type, extra] of pagesOf(template.id, template.modes, ARCADE_PAGES, "arPage")) {
    const page = drawn("arcade", template.id, type, extra);
    expect([template.id, type, extra, arcadeTextDefaults(page.style, type).headline.fontSize]).toEqual([template.id, type, extra, page.size]);
  }
});
