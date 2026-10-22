import { expect, test } from "bun:test";
import {
  EASY_IMAGE_TEMPLATES, IMAGE_DESIGNS, NGOBROLIN_PALETTES, NGOBROLIN_TEMPLATES, getBuiltInTemplateDefaults, imageDesignForTemplate,
  renderImageSlideHtml, renderNgobrolinHtml, templateRegistry, validateEditorialStyleOverrides,
} from "../packages/template-engine/src/index";
import { SOCIAL_LIMITS, validateSocialMedia } from "../packages/shared/src/social-limits";

const style = (slug: string, extra: Record<string, unknown> = {}) => ({ ...(getBuiltInTemplateDefaults(slug) as any).editorialStyle, ...extra });

test("six Ngobrolin templates: design ngobrolin, 3:4 canvas, one layout each", () => {
  expect(NGOBROLIN_TEMPLATES.map((template) => template.layout)).toEqual(["kabar", "kutipan", "hottake", "peringkat", "versus", "carousel"]);
  for (const template of NGOBROLIN_TEMPLATES) {
    expect(imageDesignForTemplate(template.id)).toBe("ngobrolin");
    expect(templateRegistry.get(template.slug)?.dimensions).toEqual({ width: 1080, height: 1440 });
    expect(getBuiltInTemplateDefaults(template.id)).toMatchObject({ width: 1080, height: 1440, aspectRatio: "3:4" });
    expect(style(template.slug).nkLayout).toBe(template.layout);
  }
  expect(IMAGE_DESIGNS.find((design) => design.id === "tmpl_nk_carousel")?.allowedModes).toEqual(["carousel"]);
  expect(EASY_IMAGE_TEMPLATES.some((design) => design.id === "tmpl_nk_kabar")).toBe(true);
});

test("the logo is always in the top-left slot; one **word** turns serif italic", () => {
  const html = renderImageSlideHtml({ design: "ngobrolin", slideType: "cover", content: { title: "Top 5 lagu **galau**", subtitle: "A · B\nC · D", badge: "MUSIK" }, images: {}, style: style("ngobrolin-peringkat") } as any);
  expect(html).toContain('class="slot-left logo"');
  expect(html).toContain("<strong>galau</strong>");
  expect(html).toContain("aspect-ratio:3/4");
  expect(html).toContain("font-family:'Bricolage Grotesque'");
  expect(html.match(/<li /g)?.length).toBe(2);
  const text = renderImageSlideHtml({ design: "ngobrolin", slideType: "cover", content: { title: "x" }, images: {}, style: style("ngobrolin-kabar", { nkLogo: "teks" }) } as any);
  expect(text).toContain('class="wordmark"');
  expect(text).not.toContain('class="bubble"');
});

test("carousel slides: numbers, item index, fakta seru and the closing button", () => {
  const s = style("ngobrolin-carousel");
  const cover = renderImageSlideHtml({ design: "ngobrolin", slideType: "cover", slideNumber: 1, slideCount: 5, content: { title: "5 film" }, images: {}, style: s } as any);
  expect(cover).toContain(">1/5<");
  expect(cover).toContain("Geser →");
  const item = renderImageSlideHtml({ design: "ngobrolin", slideType: "textImage", slideNumber: 3, slideCount: 5, content: { heading: "Judul", body: "Isi" }, images: { primary: "/x.jpg" }, style: s } as any);
  expect(item).toContain(">02<");
  expect(item).toContain('src="/x.jpg"');
  const fakta = renderImageSlideHtml({ design: "ngobrolin", slideType: "quote", content: { quote: "Fakta", source: "Sutradara" }, images: {}, style: s } as any);
  expect(fakta).toContain("FAKTA SERU");
  expect(fakta).toContain("Sumber: Sutradara");
  const closing = renderImageSlideHtml({ design: "ngobrolin", slideType: "closing", content: { cta: "Mana **favoritmu?**", handle: "Simpan & bagikan" }, images: {}, style: s } as any);
  expect(closing).toContain("Simpan &amp; bagikan");
});

test("input is escaped and palettes are validated", () => {
  const html = renderNgobrolinHtml({ layout: "kutipan", headline: "<script>alert(1)</script>", summary: "<b>Nama</b>", source: "Peran" });
  expect(html).not.toContain("<script>alert");
  expect(html).toContain("&lt;b&gt;Nama&lt;/b&gt;");
  expect(Object.keys(NGOBROLIN_PALETTES)).toEqual(["sambal", "semangka", "senja"]);
  expect(validateEditorialStyleOverrides({ nkPalette: "senja", nkLogo: "teks", nkLayout: "versus" })).toBeNull();
  expect(validateEditorialStyleOverrides({ nkPalette: "biru" })).toContain("Palet");
  expect(validateEditorialStyleOverrides({ nkLayout: "poster" })).toContain("Layout");
});

test("Instagram takes 3:4 feed photos (1080 × 1440)", () => {
  const photo = { mimeType: "image/png", bytes: 900_000, width: 1080, height: 1440, storageKey: "x" };
  expect(validateSocialMedia("instagram", "photo", [photo], "caption")).toEqual([]);
  expect(validateSocialMedia("instagram", "photo", [{ ...photo, height: 1600 }], "caption").join(" ")).toContain("terlalu tinggi");
  expect(SOCIAL_LIMITS.instagram.kinds.photo.image.minAspect).toBe(3 / 4);
});
