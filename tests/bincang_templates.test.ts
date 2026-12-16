import { expect, test } from "bun:test";
import {
  EASY_IMAGE_TEMPLATES, IMAGE_DESIGNS, BINCANG_PALETTES, BINCANG_TEMPLATES, getBuiltInTemplateDefaults, imageDesignForTemplate, bincangCarouselSlides, bincangHeadlineSize, bincangItemPhoto,
  renderImageSlideHtml, renderBincangHtml, templateRegistry, validateEditorialStyleOverrides, normalizeBrand, bincangMark,
} from "../packages/template-engine/src/index";
import { SOCIAL_LIMITS, validateSocialMedia } from "../packages/shared/src/social-limits";

const style = (slug: string, extra: Record<string, unknown> = {}) => ({ ...(getBuiltInTemplateDefaults(slug) as any).editorialStyle, ...extra });

test("Ngobrolin templates: design ngobrolin, 3:4 feed or 9:16 Reels cover, one layout each", () => {
  expect(BINCANG_TEMPLATES.map((template) => template.layout)).toEqual([
    "kabar", "kutipan", "hottake", "peringkat", "versus", "carousel",
    "berita-penuh", "berita-atas", "fakta-angka", "fakta-gelembung", "dulu-sekarang", "carousel-foto", "reels-review", "reels-ngobrol", "reels-kenapa",
  ]);
  for (const template of BINCANG_TEMPLATES) {
    const height = template.layout.startsWith("reels-") ? 1920 : 1440;
    expect(imageDesignForTemplate(template.id)).toBe("bincang");
    expect(templateRegistry.get(template.slug)?.dimensions).toEqual({ width: 1080, height });
    expect(getBuiltInTemplateDefaults(template.id)).toMatchObject({ width: 1080, height, aspectRatio: height === 1920 ? "9:16" : "3:4" });
    expect(style(template.slug).nkLayout).toBe(template.layout);
  }
  expect(IMAGE_DESIGNS.find((design) => design.id === "tmpl_bincang_carousel")?.allowedModes).toEqual(["carousel"]);
  expect(IMAGE_DESIGNS.find((design) => design.id === "tmpl_bincang_carousel_foto")?.allowedModes).toEqual(["carousel"]);
  expect(EASY_IMAGE_TEMPLATES.some((design) => design.id === "tmpl_bincang_kabar")).toBe(true);
  expect(bincangCarouselSlides("carousel-foto")).toEqual(["cover", "textImage", "textImage", "textImage", "closing"]);
  expect(bincangCarouselSlides("berita-atas")).toEqual(["cover"]);
});

test("the logo is always in the top-left slot; one **word** turns serif italic", () => {
  const html = renderImageSlideHtml({ design: "bincang", slideType: "cover", content: { title: "Top 5 lagu **galau**", subtitle: "A · B\nC · D", badge: "MUSIK" }, images: {}, brand: normalizeBrand({}, "Ngobrolin Kultur"), style: style("bincang-peringkat") } as any);
  expect(html).toContain('class="slot-left logo"');
  expect(html).toContain("<strong>galau</strong>");
  expect(html).toContain("aspect-ratio:3/4");
  expect(html).toContain("font-family:'Bricolage Grotesque'");
  expect(html.match(/<li /g)?.length).toBe(2);
  const text = renderImageSlideHtml({ design: "bincang", slideType: "cover", content: { title: "x" }, images: {}, brand: normalizeBrand({}, "Ngobrolin Kultur"), style: style("bincang-kabar", { nkLogo: "teks" }) } as any);
  expect(text).toContain('class="wordmark"');
  expect(text).not.toContain('class="bubble"');
});

test("carousel slides: numbers, item index, fakta seru and the closing button", () => {
  const s = style("bincang-carousel");
  const cover = renderImageSlideHtml({ design: "bincang", slideType: "cover", slideNumber: 1, slideCount: 5, content: { title: "5 film" }, images: {}, style: s } as any);
  expect(cover).toContain(">1/5<");
  expect(cover).toContain("Geser →");
  const item = renderImageSlideHtml({ design: "bincang", slideType: "textImage", slideNumber: 3, slideCount: 5, content: { heading: "Judul", body: "Isi" }, images: { primary: "/x.jpg" }, style: s } as any);
  expect(item).toContain(">02<");
  expect(item).toContain('src="/x.jpg"');
  const fakta = renderImageSlideHtml({ design: "bincang", slideType: "quote", content: { quote: "Fakta", source: "Sutradara" }, images: {}, style: s } as any);
  expect(fakta).toContain("FAKTA SERU");
  expect(fakta).toContain("Sumber: Sutradara");
  const closing = renderImageSlideHtml({ design: "bincang", slideType: "closing", content: { cta: "Mana **favoritmu?**", handle: "Simpan & bagikan" }, images: {}, style: s } as any);
  expect(closing).toContain("Simpan &amp; bagikan");
});

test("input is escaped and palettes are validated", () => {
  const html = renderBincangHtml({ layout: "kutipan", headline: "<script>alert(1)</script>", summary: "<b>Nama</b>", source: "Peran" });
  expect(html).not.toContain("<script>alert");
  expect(html).toContain("&lt;b&gt;Nama&lt;/b&gt;");
  expect(Object.keys(BINCANG_PALETTES)).toEqual(["sambal", "semangka", "senja"]);
  expect(validateEditorialStyleOverrides({ nkPalette: "senja", nkLogo: "teks", nkLayout: "versus" })).toBeNull();
  expect(validateEditorialStyleOverrides({ nkPalette: "biru" })).toContain("Palet");
  expect(validateEditorialStyleOverrides({ nkLayout: "poster" })).toContain("Layout");
});

test("Figma photo layouts: logo slot, label, photo frames and the Reels safe area", () => {
  const html = (slug: string, input: Record<string, any>) => renderImageSlideHtml({ design: "bincang", slideType: "cover", images: {}, style: style(slug), ...input } as any);
  const penuh = html("bincang-berita-penuh", { content: { title: "Judul **singkat**", badge: "Film", source: "Variety" }, images: { primary: "/a.jpg" } });
  expect(penuh).toContain("aspect-ratio:1080/1440");
  // The label is the workspace tagline (Brand → Identitas), "KABAR TERKINI" without one.
  expect(penuh).toContain(">KABAR TERKINI<");
  const tagged = html("bincang-berita-penuh", { content: { title: "x" }, images: { primary: "/a.jpg" }, brand: normalizeBrand({ tagline: "KABAR KULTUR" }, "Ngobrolin") });
  expect(tagged).toContain(">KABAR KULTUR<");
  expect(penuh).toContain(">Film · Variety<");
  expect(penuh).toContain("<strong>singkat</strong>");
  expect(penuh).toContain('src="/a.jpg"');
  expect(penuh).toContain("font-family:Inter;");
  // Empty photos keep Figma's placeholder fill and hint.
  expect(html("bincang-berita-atas", { content: { title: "x" } })).toContain("Tempel foto di sini");
  // Dulu vs sekarang: two photos, labels from title and subtitle.
  const dulu = html("bincang-dulu-sekarang", { content: { title: "Dulu · **2004**", subtitle: "" }, images: { primary: "/a.jpg", secondary: "/b.jpg" } });
  expect(dulu).toContain('src="/b.jpg"');
  expect(dulu).toContain(">Dulu · 2004<");
  expect(dulu).toContain(">SEKARANG<");
  // Fakta: the number is the subtitle; the label defaults to FAKTA and follows nkLabel.
  const angka = html("bincang-fakta-angka", { content: { title: "Fakta", subtitle: "87%" } });
  expect(angka).toContain('class="angka"');
  expect(angka).toContain(">FAKTA<");
  expect(html("bincang-fakta-angka", { content: { title: "x" }, style: style("bincang-fakta-angka", { nkLabel: "jambu" }) })).toContain(`background:${BINCANG_PALETTES.sambal.sorot};color:${BINCANG_PALETTES.sambal.arang}`);
  expect(html("bincang-fakta-gelembung", { content: { title: "x" } })).toContain("clip-path:url(#nk-bubble)");
  // Reels covers: 9:16, logo and label at y 320.
  const reels = html("bincang-reels-review", { content: { title: "Review **60 detik**", subtitle: "Film" } });
  expect(reels).toContain("aspect-ratio:1080/1920");
  expect(reels).toContain(`top:${+(320 / 10.8).toFixed(4)}cqw`);
  expect(reels).toContain(">FILM<");
});

test("Carousel foto: items cycle photo above, full and two photos unless a page picks one", () => {
  const s = style("bincang-carousel-foto");
  const item = (slideNumber: number, content: Record<string, any> = {}) => renderImageSlideHtml({ design: "bincang", slideType: "textImage", slideNumber, slideCount: 5, content: { heading: "Judul", body: "Isi", ...content }, images: { primary: "/a.jpg", secondary: "/b.jpg" }, style: s } as any);
  expect(bincangItemPhoto(undefined, 2)).toBe("atas");
  expect(bincangItemPhoto(undefined, 3)).toBe("penuh");
  expect(bincangItemPhoto(undefined, 4)).toBe("dua");
  expect(bincangItemPhoto("dua", 2)).toBe("dua");
  expect(item(2)).toContain(">01<");
  expect(item(2)).not.toContain('src="/b.jpg"');
  expect(item(4)).toContain('src="/b.jpg"');
  expect(item(2, { nkPhoto: "dua" })).toContain('src="/b.jpg"');
  expect(item(3)).toContain(">3/5<");
  const closing = renderImageSlideHtml({ design: "bincang", slideType: "closing", slideNumber: 5, slideCount: 5, content: { cta: "Mana **favoritmu?**" }, images: {}, style: s } as any);
  expect(closing).toContain("Simpan &amp; bagikan");
  expect(validateEditorialStyleOverrides({ nkLayout: "carousel-foto", nkLabel: "kunyit" })).toBeNull();
  expect(validateEditorialStyleOverrides({ nkLabel: "biru" })).toContain("label");
});

test("Instagram takes 3:4 feed photos (1080 × 1440)", () => {
  const photo = { mimeType: "image/png", bytes: 900_000, width: 1080, height: 1440, storageKey: "x" };
  expect(validateSocialMedia("instagram", "photo", [photo], "caption")).toEqual([]);
  expect(validateSocialMedia("instagram", "photo", [{ ...photo, height: 1600 }], "caption").join(" ")).toContain("terlalu tinggi");
  expect(SOCIAL_LIMITS.instagram.kinds.photo.image.minAspect).toBe(3 / 4);
});

test("a new Ngobrolin carousel starts with its five pages and takes the source photos in order", async () => {
  const { buildImageOutputInput } = await import("../apps/web/src/lib/server/output-plan");
  const plan = (templateId: string, sourceAssetIds: string[]) => buildImageOutputInput({ contentId: "c", imageMode: "carousel", imageTemplateId: templateId, sourceAssetIds, title: "Judul", summary: "" }).initialSlides!;
  expect(plan("tmpl_bincang_carousel_foto", []).map((slide) => slide.templateSlideType)).toEqual(["cover", "textImage", "textImage", "textImage", "closing"]);
  expect(plan("tmpl_bincang_carousel", ["a"]).map((slide) => slide.templateSlideType)).toEqual(["cover", "textImage", "textImage", "quote", "closing"]);
  const many = plan("tmpl_bincang_carousel_foto", ["a", "b", "c", "d", "e", "f", "g"]);
  expect(many.map((slide) => slide.templateSlideType)).toEqual(["cover", "textImage", "textImage", "textImage", "textImage", "textImage", "closing"]);
  expect(many.map((slide) => slide.content.image)).toEqual(["a", "b", "c", "d", "e", "f", "g"]);
  expect(many[0].content.title).toBe("Judul");
  // Other designs keep one slide per source image.
  expect(plan("tmpl_classic_white_images", ["a", "b", "c"]).length).toBe(3);
});

test("the page's title size (headline.fontSize) replaces the frame's, in both families", () => {
  const size = (slug: string, slideType: string, fontSize?: number) => renderImageSlideHtml({ design: "bincang", slideType, content: { title: "Judul", heading: "Judul", cta: "Ajak", quote: "Q" }, images: {}, style: style(slug, fontSize ? { headline: { fontSize, autoFit: true } } : {}) } as any);
  const px = (n: number) => `calc(var(--k, 1) * ${+(n / 10.8).toFixed(4)}cqw)`;
  expect(bincangHeadlineSize("berita-atas")).toBe(80);
  expect(bincangHeadlineSize("carousel-foto", "textImage")).toBe(72);
  expect(bincangHeadlineSize("carousel", "closing")).toBe(135);
  expect(bincangHeadlineSize("dulu-sekarang")).toBe(0);
  expect(size("bincang-berita-atas", "cover")).toContain(`font-size:${px(80)}`);
  expect(size("bincang-berita-atas", "cover", 60)).toContain(`font-size:${px(60)}`);
  expect(size("bincang-carousel-foto", "textImage", 90)).toContain(`font-size:${px(90)}`);
  expect(size("bincang-kabar", "cover", 70)).toContain(`font-size:${px(70)}`);
  expect(size("bincang-kabar", "cover")).toContain(`font-size:${px(95)}`);
});

test("Reels covers stay out of image and carousel pickers; their cover document is 9:16", async () => {
  const { isReelsCoverTemplate, BINCANG_REELS_COVER_IDS, reelsCoverHtml } = await import("../packages/template-engine/src/index");
  expect(BINCANG_REELS_COVER_IDS.length).toBe(3);
  expect(isReelsCoverTemplate("tmpl_bincang_reels_review")).toBe(true);
  expect(isReelsCoverTemplate("tmpl_bincang_kabar")).toBe(false);
  expect(EASY_IMAGE_TEMPLATES.some((design) => isReelsCoverTemplate(design.id))).toBe(false);
  // Existing outputs made with them still render (the design lookup is unchanged).
  expect(imageDesignForTemplate("tmpl_bincang_reels_kenapa")).toBe("bincang");
  const { templatesForFormat } = await import("../apps/web/src/lib/output-formats");
  expect(templatesForFormat("single").some((template) => isReelsCoverTemplate(template.id))).toBe(false);
  const html = reelsCoverHtml({ templateId: "tmpl_bincang_reels_ngobrol", title: "Nama Tamu", subtitle: "soal anime", imageUrl: "data:image/jpeg;base64,AA" });
  expect(html).toContain("aspect-ratio:1080/1920");
  expect(html).toContain("Nama Tamu");
  expect(() => reelsCoverHtml({ templateId: "tmpl_bincang_kabar" })).toThrow();
});

test("page options: own number, extra paragraph, photo size, title face and another layout per page", () => {
  const page = (slug: string, slideType: string, content: Record<string, any>, extra: Record<string, unknown> = {}) =>
    renderImageSlideHtml({ design: "bincang", slideType, slideNumber: 2, slideCount: 5, content: { heading: "Judul", body: "Isi", title: "Judul", ...content }, images: { primary: "/a.jpg" }, style: style(slug, extra) } as any);
  const px = (n: number) => `${+(n / 10.8).toFixed(4)}cqw`;
  expect(page("bincang-carousel-foto", "textImage", { nkNumber: "#1" })).toContain(">#1<");
  expect(page("bincang-carousel", "textImage", { nkNumber: "Top 5" })).toContain(">Top 5<");
  expect(page("bincang-carousel-foto", "textImage", { nkExtra: "Paragraf lain" })).toContain("Paragraf lain");
  expect(page("bincang-carousel-foto", "textImage", { source: "Dexerto" })).toContain("Sumber: Dexerto");
  // Foto atas at 120%: the photo is 1080 high and the text starts 50 px under it.
  const taller = page("bincang-carousel-foto", "textImage", {}, { nkPhotoSize: 120 });
  expect(taller).toContain(`height:${px(1080)}`);
  expect(taller).toContain(`top:${px(1130)}`);
  expect(page("bincang-carousel", "textImage", {}, { nkPhotoSize: 50 })).toContain(`height:calc(var(--k, 1) * ${px(236)})`);
  expect(page("bincang-berita-atas", "cover", {}, { nkTitleFont: "garamond" })).toContain("h1,h1 strong,h1 em{font-family:'EB Garamond'");
  // A page of the canvas carousel drawn as Fakta + angka: heading/body become fact and number.
  const mixed = page("bincang-carousel", "textImage", { heading: "Fakta", body: "87%" }, { nkLayout: "fakta-angka" });
  expect(mixed).toContain('class="angka"');
  expect(mixed).toContain(">87%<");
  expect(validateEditorialStyleOverrides({ nkPhotoSize: 200 })).toContain("Ukuran foto");
  expect(validateEditorialStyleOverrides({ nkTitleFont: "comic" })).toContain("Font");
});

test("the logo slot is drawn from the workspace name", () => {
  expect(bincangMark("Ngobrolin Kultur")).toEqual({ lead: "ngobrolin", last: "Kultur", initials: "nk", label: "Ngobrolin Kultur" });
  expect(bincangMark("  Kabar   Kampus Kita ")).toEqual({ lead: "kabar kampus", last: "Kita", initials: "kk", label: "Kabar Kampus Kita" });
  expect(bincangMark("Ruang")).toEqual({ lead: "", last: "Ruang", initials: "ru", label: "Ruang" });
  expect(bincangMark("")).toEqual({ lead: "", last: "", initials: "", label: "" });
  const draw = (name: string, nkLogo: string) => renderImageSlideHtml({ design: "bincang", slideType: "cover", content: { title: "x" }, images: {}, brand: normalizeBrand({}, name), style: { nkLayout: "kabar", nkLogo } } as any);
  expect(draw("Ngobrolin Kultur", "teks")).toContain('>ngobrolin <em style="color:');
  expect(draw("Ngobrolin Kultur", "teks")).toContain('">Kultur.</em></span>');
  expect(draw("A <b> & Co", "teks")).toContain(">a &lt;b&gt; &amp; <em");
  expect(draw("Kabar Kampus", "ikon")).toContain('aria-label="Kabar Kampus"');
  expect(draw("Kabar Kampus", "ikon")).toMatch(/>kk<\/text><\/svg>/);
  // No workspace name: the slot stays, empty.
  expect(draw("", "ikon")).toContain('<div class="slot-left logo"></div>');
});
