import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import {
  CAHAYA_FIELD_LABELS, CAHAYA_TEMPLATES, IMAGE_DESIGNS, cahayaCarouselPages, cahayaItemNumber, cahayaNeedsPhoto, cahayaPageIssue, cahayaTakesCredit, cahayaTextDefaults, creditLine,
  getBuiltInTemplateDefaults, imageDesignForTemplate, normalizeBrand, renderImageSlideHtml, resolveCahayaStyle, templateRegistry, validateEditorialStyleOverrides,
} from "../packages/template-engine/src";

const style = (id: string) => { const d = getBuiltInTemplateDefaults(id) as any; return { ...d, ...(d.editorialStyle || {}) }; };
const render = (id: string, slideType: string, content: Record<string, any>, extra: Record<string, any> = {}, input: Record<string, any> = {}) =>
  renderImageSlideHtml({ design: "cahaya", slideType, content, images: { primary: "/foto.jpg" }, logoUrl: "/logo.png", style: { ...style(id), ...extra }, ...input } as any);
const count = (html: string, part: string) => html.split(part).length - 1;

describe("Cahaya templates", () => {
  test("are 3:4 image designs of their own, registered with their layout", () => {
    expect(CAHAYA_TEMPLATES.filter((t) => t.modes[0] === "carousel").map((t) => [t.id, t.layout])).toEqual([["tmpl_cahaya_kyc", "kyc"], ["tmpl_cahaya_daftar", "daftar"], ["tmpl_cahaya_panorama", "panorama"]]);
    for (const t of CAHAYA_TEMPLATES) {
      expect(imageDesignForTemplate(t.id)).toBe("cahaya");
      expect(IMAGE_DESIGNS.find((d) => d.id === t.id)?.allowedModes).toEqual(t.modes);
      expect(templateRegistry.get(t.slug)?.dimensions).toEqual({ width: 1080, height: t.layout.startsWith("reels") ? 1920 : 1440 });
      expect((getBuiltInTemplateDefaults(t.id) as any).editorialStyle).toMatchObject({ chLayout: t.layout, chTheme: "gelap", chRubrik: t.rubrik });
      expect(templateRegistry.createDefaultSlide(t.slug, "cover", 1).content?.badge).toBe("");
    }
  });

  test("the glass panel shows the page's own photo: one picture, one crop", () => {
    const html = render("tmpl_cahaya_berita_kaca", "cover", { title: "Judul", cropX: 30, cropY: 70 });
    expect(count(html, 'src="/foto.jpg"')).toBe(2);
    expect(count(html, "object-position:30% 70%")).toBe(2);
    expect(html).toMatch(/filter:blur\(4\.25926cqw\) brightness\(\.4\) saturate\(1\.15\)/);
    // No photo yet: a plain panel, nothing blurred.
    expect(render("tmpl_cahaya_berita_kaca", "cover", { title: "Judul" }, {}, { images: {} })).not.toContain("blur(4.25926cqw)\"><img");
  });

  test("light, line and grain are CSS and SVG: no picture but the photo and the logo", () => {
    for (const theme of ["gelap", "terang"]) for (const [id, type, page] of [["tmpl_cahaya_berita", "cover", undefined], ["tmpl_cahaya_berita_kaca", "cover", undefined], ["tmpl_cahaya_kyc", "textImage", "angka"]] as const) {
      const html = render(id, type, { title: "Judul", heading: "Judul", nkNumber: "1%" }, { chTheme: theme, chPage: page });
      expect(html).not.toContain("data:image/");
      expect(html).toContain("<feTurbulence");
      expect(new Set(html.match(/<img [^>]*src="([^"]+)"/g)?.map((tag) => /src="([^"]+)"/.exec(tag)![1]))).toEqual(new Set(page ? ["/logo.png"] : ["/foto.jpg", "/logo.png"]));
    }
  });

  test("the theme is a choice of the page: the same page in dark or light", () => {
    const dark = render("tmpl_cahaya_berita", "cover", { title: "Judul", source: "© Pemilik" });
    const light = render("tmpl_cahaya_berita", "cover", { title: "Judul", source: "© Pemilik" }, { chTheme: "terang" });
    expect(dark).toContain("main{position:relative;width:100%;overflow:hidden;background:#0C0D0D;color:#FFFFFA");
    expect(light).toContain("main{position:relative;width:100%;overflow:hidden;background:#FFFFFA;color:#141414");
    // Light pages mark the key line with a block, dark pages write it in yellow.
    const line = (theme: string) => render("tmpl_cahaya_berita_kaca", "cover", { title: "Judul", subtitle: "8 April 2027" }, { chTheme: theme });
    expect(line("gelap")).toMatch(/class="info sm summary" style="color:#EEFF33">8 April 2027</);
    expect(line("terang")).toMatch(/class="info info--stabilo sm summary">8 April 2027</);
  });

  test("the strip names the rubrik, with the episode number or a label", () => {
    expect(render("tmpl_cahaya_kyc", "cover", { title: "Kenapa?", badge: "12" })).toContain(">Tahukah Kamu #12</span>");
    expect(render("tmpl_cahaya_berita", "cover", { title: "Judul", badge: "Rumor" })).toContain(">Berita · Rumor</span>");
    expect(render("tmpl_cahaya_kyc", "cover", { title: "Kenapa?" }, { chRubrikName: "Kenali Budayamu" })).toContain(">Kenali Budayamu</span>");
    expect(render("tmpl_cahaya_berita", "cover", { title: "Judul" }, { categoryVisible: false })).not.toContain('class="strip');
  });

  test("a new carousel is a cover, glass below, a number, glass above and the closing page", () => {
    expect(cahayaCarouselPages("kyc")).toEqual([
      { type: "cover" }, { type: "textImage", style: { chPage: "bawah" } }, { type: "textImage", style: { chPage: "angka" } }, { type: "textImage", style: { chPage: "atas" } }, { type: "closing" },
    ]);
    expect(cahayaCarouselPages("berita")).toEqual([{ type: "cover" }]);
    const at = (chPage: string | undefined, content = {}) => render("tmpl_cahaya_kyc", "textImage", { heading: "Judul", body: "Isi", ...content }, { chPage }, { slideNumber: 4, slideCount: 5, itemNumber: 2 });
    expect(at("bawah")).toContain("ch-bawah");
    expect(at(undefined)).toContain("ch-bawah");
    expect(at("atas")).toContain("ch-atas");
    expect(at("atas")).toContain(">4/5</span>");
    expect(at("atas")).toMatch(/class="nomor"><span>2<\/span>/);
    expect(at("atas", { nkNumber: "7" })).toMatch(/class="nomor"><span>7<\/span>/);
  });

  test("item numbers skip the number pages", () => {
    const slides = [{ templateSlideType: "cover" }, { templateSlideType: "textImage" }, { templateSlideType: "textImage", styleOverrides: { chPage: "angka" } }, { templateSlideType: "textImage", styleOverrides: { chPage: "atas" } }];
    expect(slides.map((_, i) => cahayaItemNumber(slides, i))).toEqual([0, 1, 1, 2]);
  });

  test("the number page draws only a number a person typed", () => {
    const page = (content: Record<string, any>, extra = {}) => render("tmpl_cahaya_kyc", "textImage", { heading: "Cuma sekitar", ...content }, { chPage: "angka" }, { slideNumber: 3, slideCount: 5, itemNumber: 1, ...extra });
    expect(page({ nkNumber: "1%" })).toMatch(/class="angka"><span>1%<\/span>/);
    expect(page({})).not.toContain('class="angka"');
    // The editor says what is missing; a render never does.
    expect(page({}, { imageSlots: true })).toContain("Isi angkanya");
    expect(page({})).not.toContain("Isi angkanya");
  });

  test("a number page needs a person's number and no photo; the other pages a photo", () => {
    expect(cahayaPageIssue("textImage", {}, { chPage: "angka" })).toBe("isi angka besarnya, atau ganti tata letak halamannya.");
    expect(cahayaPageIssue("textImage", { nkNumber: "1%" }, { chPage: "angka" })).toBeNull();
    expect(cahayaPageIssue("textImage", {}, { chPage: "atas" })).toBeNull();
    expect(cahayaPageIssue("cover", {}, {})).toBeNull();
    expect([["cover", {}], ["textImage", { chPage: "bawah" }], ["textImage", { chPage: "angka" }], ["closing", {}]].map(([type, s]) => cahayaNeedsPhoto(type as string, s as any))).toEqual([true, true, false, false]);
    expect([["berita", "cover"], ["kaca", "cover"], ["kyc", "cover"], ["kyc", "textImage"], ["kyc", "closing"]].map(([l, type]) => cahayaTakesCredit(l as any, type))).toEqual([true, false, false, true, false]);
  });

  test("the closing page names the accounts and shows the workspace's mascot, when it has one", () => {
    const brand = normalizeBrand({ instagram: "@kabarin", tiktok: "@kabarin.id", mascotUrl: "/api/storage/branding/ws_a/maskot.png" }, "Kabarin");
    const page = (content: Record<string, any>, extra: Record<string, any> = {}, withBrand: any = brand) => render("tmpl_cahaya_kyc", "closing", content, extra, { images: {}, brand: withBrand, slideNumber: 5, slideCount: 5 });
    expect(page({})).toContain("@kabarin");
    expect(page({})).toContain("Di TikTok: @kabarin.id");
    expect(page({})).toContain('class="maskot" src="/api/storage/branding/ws_a/maskot.png"');
    expect(page({ handle: "@satu\n@dua" })).toContain("@satu<br>@dua");
    expect(page({}, { chMascot: false })).not.toContain('class="maskot"');
    expect(page({}, {}, normalizeBrand({}, "Kabarin"))).not.toContain('class="maskot"');
  });

  test("the credit line says Sumber for a site, and leaves an owner's credit as typed", () => {
    expect(creditLine("nippon.com")).toBe("Sumber: nippon.com");
    expect(creditLine("Sumber: nippon.com")).toBe("Sumber: nippon.com");
    expect(creditLine("Judul Karya, 2001 © Pemilik")).toBe("Judul Karya, 2001 © Pemilik");
    expect(render("tmpl_cahaya_berita_kaca", "cover", { title: "x", source: "Switch 2, PS5" })).toContain(">Switch 2, PS5<");
    expect(CAHAYA_FIELD_LABELS.kyc.source).toBe("");
  });

  test("checks its page style and starts the editor from the design's own type", () => {
    expect(validateEditorialStyleOverrides({ chLayout: "kaca", chTheme: "terang", chRubrik: "kyc", chPage: "angka", chMascot: false, headline: { fontFamily: "archivo" } } as any)).toBeNull();
    expect(validateEditorialStyleOverrides({ chTheme: "neon" } as any)).toBe("Tema Cahaya tidak dikenal.");
    expect(validateEditorialStyleOverrides({ chPage: "miring" } as any)).toBe("Tata letak halaman Cahaya tidak dikenal.");
    expect(resolveCahayaStyle({ chLayout: "kyc" })).toMatchObject({ theme: "gelap", rubrik: "kyc", page: "bawah" });
    expect(cahayaTextDefaults({ chLayout: "berita" }, "berita").headline).toMatchObject({ fontFamily: "archivo", fontSize: 138, fontWeight: 300 });
    expect(cahayaTextDefaults({ chLayout: "kyc" }, "kyc", "textImage").headline).toMatchObject({ fontSize: 78, fontWeight: 500 });
    // An untouched page carries none of the editor's overrides.
    expect(render("tmpl_cahaya_berita", "cover", { title: "Judul" })).not.toMatch(/\.hl\{[^}]*!important/);
    expect(render("tmpl_cahaya_berita", "cover", { title: "Judul" }, { headline: { fontSize: 90 } })).toContain(".hl{font-size:calc(var(--k, 1) * 8.3333cqw)!important}");
  });
});

describe("Cahaya and Arcade in the repository", () => {
  const dir = "packages/template-engine/src";
  test("name no media, person or mascot: the repository has a public copy", () => {
    const files = readdirSync(dir).filter((name) => /^(cahaya|arcade|light-effects)/.test(name));
    expect(files.length).toBeGreaterThanOrEqual(4);
    for (const name of files) expect([name, /moku|ngobrolin|kultur/i.test(readFileSync(`${dir}/${name}`, "utf8"))]).toEqual([name, false]);
  });
  test("carry no picture data", () => {
    for (const name of readdirSync(dir).filter((file) => /^(cahaya|arcade|light-effects)/.test(file))) expect([name, readFileSync(`${dir}/${name}`, "utf8").includes("data:image")]).toEqual([name, false]);
  });
});
