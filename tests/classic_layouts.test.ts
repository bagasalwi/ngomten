import { describe, expect, test } from "bun:test";
import { EMPTY_BRAND, renderImageSlideHtml, resolveEditorialStyles, resolveEmphasisWeight, validateEditorialStyleOverrides } from "../packages/template-engine/src";

const classic = (title: string, style: Record<string, any> = {}) => renderImageSlideHtml({
  design: "classic", slideType: "cover", content: { title, badge: "KULTUR", source: "" },
  images: { primary: "https://example.com/a.jpg" }, style,
});
const strongWeight = (html: string) => Number(/\.headline strong\{font-weight:(\d+)/.exec(html)?.[1]);

describe("bold words (emphasis weight)", () => {
  test("auto is one step above the text", () => {
    expect(resolveEmphasisWeight(400)).toBe(500);
    expect(resolveEmphasisWeight(700, "auto")).toBe(800);
    expect(resolveEmphasisWeight(900)).toBe(900);
    expect(resolveEmphasisWeight(400, 700)).toBe(700);
  });

  test("Classic: regular title with **marked** words gets Medium by default", () => {
    expect(strongWeight(classic("Naruto **Cafe** dibuka"))).toBe(500);
  });

  test("Classic: a picked weight wins", () => {
    expect(strongWeight(classic("Naruto **Cafe** dibuka", { headline: { emphasisWeight: 800 } }))).toBe(800);
    expect(strongWeight(classic("Naruto **Cafe** dibuka", { headline: { fontWeight: 700 } }))).toBe(800);
  });

  test("stored values are tidied and checked", () => {
    expect(resolveEditorialStyles({ headline: { emphasisWeight: 650 } }, "classic").headline.emphasisWeight).toBe(700);
    expect(resolveEditorialStyles({}, "classic").headline.emphasisWeight).toBe("auto");
    expect(validateEditorialStyleOverrides({ headline: { emphasisWeight: 300 } })).toContain("emphasisWeight");
    expect(validateEditorialStyleOverrides({ headline: { emphasisWeight: "auto" } })).toBeNull();
  });
});

describe("Classic photo area (mediaLayout)", () => {
  const page = (content: Record<string, unknown>, secondary?: string) => renderImageSlideHtml({
    design: "classic", slideType: "textImage", content: { heading: "Judul", ...content },
    images: { primary: "https://example.com/a.jpg", secondary }, imageSlots: true, slideId: "s1", style: {},
  });

  test("single keeps one photo slot", () => {
    const html = page({});
    expect(html).toContain('data-slot="slides.s1.image"');
    expect(html).not.toContain("slides.s1.secondaryImage");
  });

  test("split side by side and stacked: two photo slots", () => {
    for (const layout of ["split-x", "split-y"]) {
      const html = page({ mediaLayout: layout }, "https://example.com/b.jpg");
      expect(html).toContain(`media--${layout}`);
      expect(html).toContain('data-slot="slides.s1.image"');
      expect(html).toContain('data-slot="slides.s1.secondaryImage"');
      expect(html).toContain("https://example.com/b.jpg");
    }
  });

  test("split without a second photo shows an empty slot to fill", () => {
    const html = page({ mediaLayout: "split-x" });
    expect(html).toContain('data-slot="slides.s1.secondaryImage"');
    expect(html).toContain("media-panel--empty");
  });

  test("circle puts the second photo in a round inset at the chosen corner", () => {
    const html = page({ mediaLayout: "circle", circlePosition: "top-right" }, "https://example.com/c.jpg");
    expect(html).toContain("inset inset--top-right");
    expect(html).toContain("https://example.com/c.jpg");
  });

  test("other designs and unknown values stay single", () => {
    expect(page({ mediaLayout: "weird" })).not.toContain(`class="media media--`);
    const spotlight = renderImageSlideHtml({ design: "spotlight", slideType: "cover", content: { title: "x", mediaLayout: "split-x" }, images: { primary: "https://example.com/a.jpg" }, style: {} });
    expect(spotlight).not.toContain(`class="media media--`);
  });
});

describe("Classic page layouts", () => {
  const brand = { ...EMPTY_BRAND, name: "Mokultur", instagram: "@mokultur" } as any;
  const render = (slideType: string, content: Record<string, unknown>, style: Record<string, unknown> = {}, images: Record<string, string> = {}) => renderImageSlideHtml({
    design: "classic", slideType, content, images, style, imageSlots: true, slideId: "p", logoUrl: "https://e.com/logo.png", brand,
  });

  test("Classic White offers them; designs built on it do not", async () => {
    const { templateRegistry } = await import("../packages/template-engine/src");
    const types = (id: string) => Object.keys(templateRegistry.get(id)?.slideTypes || {});
    expect(types("tmpl_mokultur_white_images")).toEqual(expect.arrayContaining(["twoImage", "grid4", "imageCaption", "quote", "textOnly", "closing"]));
    for (const id of ["tmpl_mokultur_spotlight_images", "tmpl_mokultur_cinema_images", "tmpl_mokultur_news_poster_images", "tmpl_mokultur_single_image"]) {
      expect(types(id)).toEqual(["cover", "textImage", "fullImage"]);
    }
  });

  test("two photos and the grid have one slot per photo", () => {
    const two = render("twoImage", { heading: "Dua **foto**" }, {}, { primary: "https://e.com/1.jpg" });
    expect(two).toContain('data-page="twoImage"');
    for (const key of ["image", "secondaryImage"]) expect(two).toContain(`data-slot="slides.p.${key}"`);
    const grid = render("grid4", { heading: "Galeri" }, {}, { primary: "https://e.com/1.jpg", quaternary: "https://e.com/4.jpg" });
    for (const key of ["image", "secondaryImage", "tertiaryImage", "quaternaryImage"]) expect(grid).toContain(`data-slot="slides.p.${key}"`);
    expect(grid).toContain("https://e.com/4.jpg");
  });

  test("caption, quote, text and closing carry their text", () => {
    expect(render("imageCaption", { heading: "", body: "Keterangan foto" }, {}, { primary: "https://e.com/1.jpg" })).toContain("Keterangan foto");
    const quote = render("quote", { quote: "Aku **pasti** kembali", author: "Naruto", note: "Episode 1" });
    expect(quote).toContain("<strong>pasti</strong>");
    expect(quote).toContain("Naruto · Episode 1");
    const text = render("textOnly", { heading: "Poin", body: "Pembuka\n- satu\n- dua" });
    expect(text).toContain("<ul><li>satu</li><li>dua</li></ul>");
    const closing = render("closing", { cta: "Ikuti kami", handle: "@mokultur" });
    expect(closing).toContain("Ikuti kami");
    expect(closing).toContain("@mokultur");
  });

  test("logo and footer follow the page's switches", () => {
    const on = render("textOnly", { heading: "x", body: "y" });
    expect(on).toContain('class="header-logo"');
    const off = render("textOnly", { heading: "x", body: "y" }, { logoVisible: false, footerType: "none" });
    expect(off).not.toContain('class="header-logo"');
  });
});
