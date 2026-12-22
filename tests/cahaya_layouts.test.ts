import { describe, expect, test } from "bun:test";
import {
  CAHAYA_LAYOUTS, CAHAYA_REELS_COVER_IDS, CAHAYA_SAMPLES, CAHAYA_TEMPLATES, MASCOT_POSES, brandMascot, cahayaCarouselPages, cahayaKind, cahayaNeedsPhoto, cahayaPageIssue, cahayaPagesFor,
  getBuiltInTemplateDefaults, imageDesignForTemplate, isReelsCoverTemplate, normalizeBrand, pageContext, reelsCoverDesign, reelsCoverHtml, renderImageSlideHtml, resolveCahayaStyle, splitDate,
  templateRegistry, validateEditorialStyleOverrides,
} from "../packages/template-engine/src";

const style = (id: string) => { const d = getBuiltInTemplateDefaults(id) as any; return { ...d, ...(d.editorialStyle || {}) }; };
const brand = normalizeBrand({ instagram: "@kabarin", mascotName: "Kiko", mascotUrl: "/api/storage/branding/ws/sapa.png", mascotThinkUrl: "/api/storage/branding/ws/pikir.png" }, "Kabarin");
const render = (id: string, content: Record<string, any>, extra: Record<string, any> = {}, input: Record<string, any> = {}) =>
  renderImageSlideHtml({ design: "cahaya", slideType: "cover", content, images: { primary: "/foto.jpg", secondary: "/kedua.jpg" }, logoUrl: "/logo.png", brand, style: { ...style(id), ...extra }, ...input } as any);
const singles = CAHAYA_TEMPLATES.filter((t) => t.modes[0] === "single" && !CAHAYA_REELS_COVER_IDS.includes(t.id));

describe("the Cahaya family's other layouts", () => {
  test("every layout has one template, its sample words and a registered size", () => {
    expect(CAHAYA_TEMPLATES.map((t) => t.layout).sort()).toEqual([...CAHAYA_LAYOUTS].sort());
    expect(CAHAYA_TEMPLATES.length).toBe(19);
    for (const t of CAHAYA_TEMPLATES) {
      expect(imageDesignForTemplate(t.id)).toBe("cahaya");
      expect(CAHAYA_SAMPLES[t.layout].headline.length).toBeGreaterThan(3);
      expect(templateRegistry.get(t.slug)?.dimensions).toEqual({ width: 1080, height: t.layout.startsWith("reels") ? 1920 : 1440 });
    }
  });

  test("each single post draws in both themes with CSS and SVG only", () => {
    for (const t of singles) for (const chTheme of ["gelap", "terang"]) {
      const html = render(t.id, { title: "Judul", subtitle: "Ringkas", source: "Kredit", nkNumber: "8", stats: [{ value: "2020", label: "Satu" }, { value: "2024", label: "Dua" }] }, { chTheme });
      expect(html).toContain(`ch-${chTheme}`);
      expect(html).toContain("Judul");
      expect(html).not.toContain("data:image/");
      expect(html).not.toContain("undefined");
      expect(html).not.toContain("NaN");
    }
  });

  test("the glass follows the page's photos: chosen once, drawn sharp and blurred", () => {
    const html = render("tmpl_cahaya_dua_foto", { title: "x", cropX: 20, secondaryCropX: 80 });
    expect(html.split('src="/foto.jpg"').length - 1).toBe(2);
    expect(html.split('src="/kedua.jpg"').length - 1).toBe(2);
    expect(html.split("object-position:20% 50%").length - 1).toBe(2);
    expect(html.split("object-position:80% 50%").length - 1).toBe(2);
  });

  test("a score is only ever the one a person typed", () => {
    expect(render("tmpl_cahaya_ulasan", { title: "x", nkNumber: "8,5" })).toMatch(/class="skor"><span>8,5</);
    expect(render("tmpl_cahaya_ulasan", { title: "x" })).not.toContain('class="skor"');
    expect(cahayaPageIssue("cover", {}, { chLayout: "ulasan" })).toBe("isi skornya dulu. AI tidak mengisi skor.");
    expect(cahayaPageIssue("cover", { nkNumber: "8,5" }, { chLayout: "ulasan" })).toBeNull();
  });

  test("review lines carry their sign", () => {
    const html = render("tmpl_cahaya_ulasan", { title: "x", nkNumber: "8", stats: [{ value: "+", label: "Ceritanya kuat" }, { value: "-", label: "Loading lama" }, { value: "+", label: " " }] });
    expect(html).toMatch(/<b>\+<\/b><span>Ceritanya kuat</);
    expect(html).toMatch(/<b>–<\/b><span>Loading lama</);
    expect(html.split("<b>").length - 1).toBe(2);
  });

  test("a date splits into the day, large, and the year", () => {
    expect(splitDate("8 April 2027")).toEqual({ day: "8 April", year: "2027" });
    expect(splitDate("Akhir 2027")).toEqual({ day: "Akhir", year: "2027" });
    expect(splitDate("2027")).toEqual({ day: "2027", year: "" });
    expect(splitDate("Segera")).toEqual({ day: "Segera", year: "" });
    const html = render("tmpl_cahaya_tanggal", { title: "Judul Karya", subtitle: "8 April 2027" });
    expect(html).toMatch(/class="tanggal sm summary"><span>8 April</);
    expect(html).toMatch(/class="info[^>]*>2027</);
    expect(cahayaPageIssue("cover", {}, { chLayout: "tanggal" })).toBe("isi tanggalnya dulu.");
  });

  test("the timeline sets its points on the line, evenly, the last one marked", () => {
    const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ value: String(2020 + i), label: `Judul ${i}` }));
    const points = (n: number) => render("tmpl_cahaya_kronologi", { title: "x", stats: rows(n) }).match(/class="titik[^"]*"/g) || [];
    expect(points(4)).toEqual(['class="titik"', 'class="titik"', 'class="titik"', 'class="titik titik--akhir"']);
    expect(points(2)).toHaveLength(2);
    expect(points(7)).toHaveLength(4);
    expect(cahayaPageIssue("cover", { stats: rows(1) }, { chLayout: "kronologi" })).toBe("isi minimal dua tahun di kronologinya.");
    expect(cahayaPageIssue("cover", { stats: rows(2) }, { chLayout: "kronologi" })).toBeNull();
  });

  test("a rumour always says it is not confirmed", () => {
    expect(render("tmpl_cahaya_rumor", { title: "x" })).toContain(">Belum dikonfirmasi<");
    expect(render("tmpl_cahaya_rumor", { title: "x", source: "Bocoran toko" })).toMatch(/>Belum dikonfirmasi<[\s\S]*Bocoran toko/);
    expect(render("tmpl_cahaya_rumor", { title: "x" })).toContain(">Rumor</span>");
  });

  test("a memorial is black and white with the one-colour logo", () => {
    const html = render("tmpl_cahaya_duka", { title: "Nama Tokoh", subtitle: "1950 – 2026" });
    expect(html).toContain("grayscale(1)");
    expect(html).not.toContain("#EEFF33 ");
    // The light page's grey beam is half as strong as a coloured one, so it stays a shadow.
    const strongest = (page: string) => Math.max(...[...page.matchAll(/rgba\(\d+,\d+,\d+,([\d.]+)\) 3[23]\.\d+cqw/g)].map((m) => Number(m[1])));
    const light = (id: string) => strongest(render(id, { title: "x" }, { chTheme: "terang" }).split('class="sinar"')[1]!.split("</div>")[0]!);
    expect(light("tmpl_cahaya_duka") / light("tmpl_cahaya_kutipan")).toBeCloseTo(0.65, 1);
    // No one-colour logo: the main one without its colours.
    expect(html).toMatch(/class="logo logo--duka" src="\/logo\.png"[^>]*style="filter:grayscale\(1\)"/);
    const own = { ...brand, monoLogoUrl: "/api/storage/branding/ws/mono.svg" };
    expect(render("tmpl_cahaya_duka", { title: "x" }, {}, { brand: own })).toMatch(/src="\/api\/storage\/branding\/ws\/mono\.svg" alt="[^"]*">/);
    expect(render("tmpl_cahaya_duka", { title: "x" }, { chTheme: "terang" }, { brand: own })).toMatch(/mono\.svg"[^>]*style="filter:invert\(1\)"/);
  });

  test("the mascot strikes the layout's pose, or stands as the main picture", () => {
    expect(MASCOT_POSES.map((pose) => pose.id)).toEqual(["sapa", "tunjuk", "pikir", "tawa", "jempol", "hati"]);
    expect(brandMascot(brand, "pikir")).toBe("/api/storage/branding/ws/pikir.png");
    expect(brandMascot(brand, "tawa")).toBe("/api/storage/branding/ws/sapa.png");
    expect(brandMascot(normalizeBrand({}, "A"), "tawa")).toBe("");
    expect(render("tmpl_cahaya_tanya", { title: "Kenapa?" })).toContain('src="/api/storage/branding/ws/pikir.png"');
    expect(render("tmpl_cahaya_tanya", { title: "Kenapa?" }, { chPose: "sapa" })).toContain('src="/api/storage/branding/ws/sapa.png"');
    expect(render("tmpl_cahaya_tanya", { title: "Kenapa?" }, { chMascot: false })).not.toContain("/pikir.png");
    expect(validateEditorialStyleOverrides({ chPose: "salto" } as any)).toBe("Pose maskot tidak dikenal.");
    // The note is signed with the mascot's name, or plainly.
    expect(render("tmpl_cahaya_catatan", { title: "x", subtitle: "Mulai dari awal." })).toContain(">Kata Kiko<");
    expect(render("tmpl_cahaya_catatan", { title: "x", subtitle: "Mulai dari awal." }, {}, { brand: normalizeBrand({}, "A") })).toContain(">Catatan<");
    expect(render("tmpl_cahaya_catatan", { title: "x", subtitle: "Mulai.", nkExtra: "Kata editor" })).toContain(">Kata editor<");
  });

  test("which pages need a photo, and which need the second one", () => {
    const need = (chLayout: string, type = "cover", chPage?: string) => cahayaNeedsPhoto(type, { chLayout, chPage });
    expect(["maskot", "hottake", "ulasan", "tanya", "tanggal", "rumor", "duka", "reels", "reels-maskot"].map((l) => need(l))).toEqual([true, true, true, false, true, true, true, true, false]);
    expect(cahayaPageIssue("cover", { image: "a" }, { chLayout: "duafoto" })).toBe("pilih foto kedua.");
    expect(cahayaPageIssue("cover", { image: "a", secondaryImage: "b" }, { chLayout: "duafoto" })).toBeNull();
  });
});

describe("the list carousel", () => {
  const pages = [{ templateSlideType: "cover", content: {} }, ...["Satu", "Dua", "Tiga"].map((heading) => ({ templateSlideType: "textImage", content: { heading } })), { templateSlideType: "closing", content: {} }];
  const at = (i: number, content: Record<string, any> = {}) => {
    const page = pageContext("cahaya", pages, i, style("tmpl_cahaya_daftar"));
    return renderImageSlideHtml({ design: "cahaya", slideType: pages[i].templateSlideType, images: { primary: "/foto.jpg" }, brand, style: style("tmpl_cahaya_daftar"), slideNumber: i + 1, slideCount: pages.length, ...page, content: { ...page.content, ...content } } as any);
  };
  test("starts with a cover, four items and the closing page", () => {
    expect(cahayaCarouselPages("daftar").map((page) => page.type)).toEqual(["cover", "textImage", "textImage", "textImage", "textImage", "closing"]);
    expect(cahayaPagesFor("daftar").map((page) => page.id)).toEqual(["kartu"]);
  });
  test("the cover counts the items by itself, a person may write another number", () => {
    expect(at(0)).toMatch(/class="jumlah"><span>3</);
    expect(at(0, { nkNumber: "10" })).toMatch(/class="jumlah"><span>10</);
  });
  test("each item has its number, name, short info and text on the glass card", () => {
    const html = at(2, { badge: "Karya, 1997", body: "Isi." });
    expect(html).toMatch(/class="nomor nomor--kartu"><span>2</);
    expect(html).toContain(">Karya, 1997<");
    expect(html).toContain(">3/5</span>");
  });
  test("the closing page has the accounts on glass", () => {
    expect(at(4)).toContain("ch-daftar-penutup");
    expect(at(4)).toContain("@kabarin");
  });
});

describe("the panorama carousel", () => {
  const pages: any[] = [
    { templateSlideType: "cover", content: { image: "a", cropX: 40 } },
    { templateSlideType: "textImage", styleOverrides: { chPage: "tanggal" }, content: { image: "lama", cropX: 90 } },
    { templateSlideType: "textImage", styleOverrides: { chPage: "kisi" }, content: { image: "b" } },
    { templateSlideType: "textImage", styleOverrides: { chPage: "linimasa" }, content: {} },
    { templateSlideType: "textImage", content: { image: "c" } },
    { templateSlideType: "closing", content: {} },
  ];
  const base = style("tmpl_cahaya_panorama");
  const at = (i: number, content: Record<string, any> = {}, theme = "gelap") => {
    const page = pageContext("cahaya", pages, i, base);
    return renderImageSlideHtml({ design: "cahaya", slideType: pages[i].templateSlideType, images: { primary: page.content.image ? `/${page.content.image}.jpg` : undefined }, brand, style: { ...base, ...pages[i].styleOverrides, chTheme: theme }, slideNumber: i + 1, slideCount: pages.length, ...page, content: { ...page.content, ...content } } as any);
  };
  test("starts as cover, date, grid, timeline and closing", () => {
    expect(cahayaCarouselPages("panorama")).toEqual([{ type: "cover" }, { type: "textImage", style: { chPage: "tanggal" } }, { type: "textImage", style: { chPage: "kisi" } }, { type: "textImage", style: { chPage: "linimasa" } }, { type: "closing" }]);
    expect(cahayaPagesFor("panorama").map((page) => page.id)).toEqual(["teks", "tanggal", "kisi", "linimasa"]);
  });
  test("two pages share one wide photo, chosen on the first", () => {
    expect(pages.map((_, i) => pageContext("cahaya", pages, i, base).panorama)).toEqual([
      { part: "kiri", owner: 0, step: 0 }, { part: "kanan", owner: 0, step: 1 }, { part: "kiri", owner: 2, step: 2 }, { part: "kanan", owner: 2, step: 3 }, { part: "utuh", owner: 4, step: 0 }, undefined,
    ]);
    // The second page draws the first one's photo with the first one's crop.
    expect(pageContext("cahaya", pages, 1, base).content).toMatchObject({ image: "a", cropX: 40 });
    expect(pageContext("cahaya", pages, 4, base).content.image).toBe("c");
    expect(at(1)).toContain('src="/a.jpg"');
    expect(at(1)).not.toContain("lama");
  });
  test("the glass climbs from page to page, so the line runs on across the slides", () => {
    const top = (html: string) => Number(/clip-path:polygon\(0 [\d.]+cqw,100% ([\d.]+)cqw/.exec(html)![1]) * 10.8;
    expect([0, 1, 2, 3].map((i) => Math.round(top(at(i))))).toEqual([898, 796, 694, 592]);
  });
  test("each arrangement draws its own fields", () => {
    expect(at(1, { body: "8 April 2027" })).toMatch(/class="tanggal[^"]*"><span>8 April</);
    expect(at(2, { stats: [{ label: "Switch 2" }, { label: "PS5" }] })).toMatch(/class="kisi">[\s\S]*Switch 2[\s\S]*PS5/);
    expect(at(3, { stats: [{ value: "2020", label: "Satu" }, { value: "2027", label: "Dua" }] })).toMatch(/class="baris baris--akhir"/);
    expect(at(4, { heading: "Judul", body: "Isi teks" })).toContain("Isi teks");
    expect(at(5)).toContain("ch-panorama-penutup");
    // Behind the glass the photo is mirrored past its outer edge: the blur has no pale rim there.
    expect(at(0)).toContain("-webkit-box-reflect:left");
    expect(at(1)).toContain("-webkit-box-reflect:right");
  });
  test("says what is missing", () => {
    const issue = (chPage: string, content = {}) => cahayaPageIssue("textImage", content, { chLayout: "panorama", chPage });
    expect(issue("tanggal")).toBe("isi tanggalnya dulu.");
    expect(issue("kisi")).toBe("isi daftarnya dulu.");
    expect(issue("linimasa", { stats: [{ value: "2020", label: "a" }] })).toBe("isi minimal dua tahun di kronologinya.");
    expect(issue("teks")).toBeNull();
  });
  test("an arrangement of another carousel falls back to this one's first", () => {
    expect(resolveCahayaStyle({ chLayout: "panorama", chPage: "angka" }).page).toBe("teks");
    expect(resolveCahayaStyle({ chLayout: "daftar" }).page).toBe("kartu");
    expect(resolveCahayaStyle({ chLayout: "kyc", chPage: "angka" }).page).toBe("angka");
    expect(cahayaKind({ chLayout: "panorama", chPage: "kisi" }, "textImage")).toBe("panorama-kisi");
  });
});

describe("Cahaya's Reels covers", () => {
  test("are cover designs, never image posts", () => {
    expect(CAHAYA_REELS_COVER_IDS).toEqual(["tmpl_cahaya_reels_cover", "tmpl_cahaya_reels_cover_maskot"]);
    for (const id of CAHAYA_REELS_COVER_IDS) { expect(isReelsCoverTemplate(id)).toBe(true); expect(reelsCoverDesign(id)).toBe("cahaya"); }
  });
  test("draw a 9:16 page with the logo in the middle, dark or light", () => {
    const html = reelsCoverHtml({ templateId: "tmpl_cahaya_reels_cover", title: "Hampir **selalu**", imageUrl: "/f.jpg", logoUrl: "/logo.png", brand });
    expect(html).toContain("aspect-ratio:1080/1920");
    expect(html).toContain('viewBox="0 0 1080 1920"');
    expect(html).toContain("logo--tengah");
    expect(html).toContain("ch-gelap");
    expect(html).not.toContain('class="strip');
    expect(reelsCoverHtml({ templateId: "tmpl_cahaya_reels_cover_maskot", title: "x", theme: "terang", brand })).toContain("ch-terang");
  });
});
