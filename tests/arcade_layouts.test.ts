import { describe, expect, test } from "bun:test";
import {
  ARCADE_LAYOUTS, ARCADE_REELS_COVER_IDS, ARCADE_SAMPLES, ARCADE_TEMPLATES, arcadeCarouselPages, arcadeKind, arcadeNeedsPhoto, arcadePageIssue, arcadeTakesCredit, getBuiltInTemplateDefaults,
  imageDesignForTemplate, isReelsCoverTemplate, litSegments, normalizeBrand, pageContext, pixelDissolve, pixelSteps, reelsCoverDesign, reelsCoverHtml, renderImageSlideHtml, templateRegistry, validateEditorialStyleOverrides,
} from "../packages/template-engine/src";

const style = (id: string) => { const d = getBuiltInTemplateDefaults(id) as any; return { ...d, ...(d.editorialStyle || {}) }; };
const brand = normalizeBrand({ instagram: "@kabarin", mascotName: "Kiko", mascotUrl: "/api/storage/branding/ws/sapa.png" }, "Kabarin");
const render = (id: string, content: Record<string, any>, extra: Record<string, any> = {}, input: Record<string, any> = {}) =>
  renderImageSlideHtml({ design: "arcade", slideType: "cover", content, images: { primary: "/foto.jpg", secondary: "/kedua.jpg" }, logoUrl: "/logo.png", brand, style: { ...style(id), ...extra }, ...input } as any);

describe("the pixel dissolve", () => {
  test("is drawn, not a picture: 24 px cells that thicken row by row until the page is solid", () => {
    const tall = pixelDissolve("tinggi", 400), short = pixelDissolve("pendek", 600);
    expect(tall).toContain("<svg");
    expect(tall).toContain('viewBox="0 0 45 20"');
    expect(short).toContain('viewBox="0 0 45 12"');
    expect(tall + short).not.toContain("url(");
    expect(tall).toContain('shape-rendering="crispEdges"');
    // The first row has one cell in eight, a late row is full.
    expect(tall).toContain("M0 0h1v1h-1zM8 0h1v1h-1z");
    expect(tall).toContain("M0 16h45v1h-45z");
  });
});

describe("the Arcade family's other layouts", () => {
  test("every layout has a template, sample words and its size", () => {
    expect(ARCADE_TEMPLATES.map((t) => t.layout).sort()).toEqual([...ARCADE_LAYOUTS].sort());
    expect(ARCADE_TEMPLATES.length).toBe(10);
    for (const t of ARCADE_TEMPLATES) {
      expect(imageDesignForTemplate(t.id)).toBe("arcade");
      expect(ARCADE_SAMPLES[t.layout].headline.length).toBeGreaterThan(3);
      expect(templateRegistry.get(t.slug)?.dimensions).toEqual({ width: 1080, height: t.layout.startsWith("reels") ? 1920 : 1440 });
    }
  });
  test("draw with CSS and SVG only", () => {
    for (const t of ARCADE_TEMPLATES) {
      const html = render(t.id, { title: "Judul", subtitle: "8 April 2027", source: "Kredit", nkNumber: "8", stats: [{ value: "8", label: "Satu" }, { value: "7", label: "Dua" }] });
      expect([t.id, html.includes("data:image/"), html.includes("undefined"), html.includes("NaN")]).toEqual([t.id, false, false, false]);
      expect(html).toContain("Judul");
    }
  });
  test("titles shrink along the pixel face's own grid", () => {
    expect(pixelSteps(56)).toBe("1");
    expect(pixelSteps(112)).toBe("1,.8333,.6667,.5");
  });

  test("a release is a day, a year and its platforms", () => {
    const html = render("tmpl_arcade_rilis", { title: "Judul Game", subtitle: "8 April 2027", badge: "Nama acara", stats: [{ label: "Switch 2" }, { label: "PS5" }] });
    expect(html).toMatch(/class="hari sm summary">8 April</);
    expect(html).toMatch(/class="tahun">2027</);
    expect(html).toMatch(/<span>Switch 2<\/span><span>PS5<\/span>/);
    expect(arcadePageIssue("cover", {}, { arLayout: "rilis" })).toBe("isi tanggalnya dulu.");
  });
  test("versus has two photos and two bars; a bar without a share stays full", () => {
    const html = render("tmpl_arcade_versus", { title: "Siapa menang?", stats: [{ label: "Kiri", value: "75%" }, { label: "Kanan", value: "" }] });
    expect(html).toContain('src="/foto.jpg"');
    expect(html).toContain('src="/kedua.jpg"');
    expect(html).toMatch(/data-isi="9\/12"[\s\S]*data-isi="12\/12"/);
    expect([litSegments("75%", 12), litSegments("0", 12), litSegments("abc", 12), litSegments("300", 12), litSegments("8,5", 10, 10)]).toEqual([9, 0, 12, 12, 9]);
    expect(arcadePageIssue("cover", { secondaryImage: "b", stats: [{ label: "a" }] }, { arLayout: "versus" })).toBe("isi dua nama yang diadu.");
    expect(arcadePageIssue("cover", { stats: [{ label: "a" }, { label: "b" }] }, { arLayout: "versus" })).toBe("pilih foto kedua.");
  });
  test("a review shows only what a person scored", () => {
    const rows = [{ label: "Cerita", value: "9" }, { label: "Musik", value: "" }];
    const html = render("tmpl_arcade_ulasan", { title: "Judul Game", nkNumber: "8,5", stats: rows });
    expect(html).toMatch(/class="skor">8,5</);
    expect(html).toMatch(/data-isi="9\/10"[\s\S]*data-isi="0\/10"/);
    expect(html).toContain("Skor versi Kabarin");
    expect(render("tmpl_arcade_ulasan", { title: "x" })).not.toContain('class="skor"');
    const issue = (content: any) => arcadePageIssue("cover", content, { arLayout: "ulasan" });
    expect(issue({ stats: rows })).toBe("isi skornya dulu. AI tidak mengisi skor.");
    expect(issue({ nkNumber: "8", stats: rows })).toBe("isi nilai tiap baris. AI tidak mengisi nilai.");
    expect(issue({ nkNumber: "8", stats: [rows[0]] })).toBeNull();
    expect(issue({ nkNumber: "8" })).toBeNull();
  });
  test("a hot take is a boss with a menu", () => {
    const html = render("tmpl_arcade_hottake", { title: "**Bukan** yang terbaik", subtitle: "Nama bos", nkExtra: "Bos terakhir" });
    expect(html).toContain(">Nama bos<");
    expect(html).toContain(">Bos terakhir<");
    expect(html).toContain(">Setuju<");
    expect(html).toContain(">Nggak<");
    expect(html).toContain("Tulis pilihanmu di komentar");
    expect(render("tmpl_arcade_hottake", { title: "x", stats: [{ label: "Iya" }, { label: "Bukan" }] })).toMatch(/>Iya<[\s\S]*>Bukan</);
  });
  test("a poll numbers its options", () => {
    const html = render("tmpl_arcade_polling", { title: "Mana?", stats: [{ label: "Satu", value: "Bab 1" }, { label: "Dua" }, { label: "Tiga" }, { label: "Empat" }, { label: "Lima" }] });
    expect(html).toMatch(/1\. Satu[\s\S]*Bab 1[\s\S]*4\. Empat/);
    expect(html).not.toContain("Lima");
    expect(arcadePageIssue("cover", { stats: [{ label: "a" }] }, { arLayout: "polling" })).toBe("isi minimal dua pilihan.");
  });
  test("a question is answered by the mascot, with its name on the label", () => {
    expect(render("tmpl_arcade_tanya", { title: "Kenapa?", subtitle: "@akun nanya:" })).toMatch(/Geser, aku jawab\.[\s\S]*>Kiko</);
    expect(render("tmpl_arcade_tanya", { title: "Kenapa?" }, {}, { brand: normalizeBrand({}, "A") })).not.toContain('class="label');
    expect(arcadeNeedsPhoto("cover", { arLayout: "tanya" })).toBe(false);
  });
});

describe("the Stage carousel", () => {
  const pages: any[] = [
    { templateSlideType: "cover", content: {} }, { templateSlideType: "textImage", content: { heading: "Satu" } }, { templateSlideType: "textImage", styleOverrides: { arPage: "data" }, content: { heading: "Data" } },
    { templateSlideType: "textImage", content: { heading: "Dua" } }, { templateSlideType: "closing", content: {} },
  ];
  const base = style("tmpl_arcade_stage");
  const at = (i: number, content: Record<string, any> = {}) => {
    const page = pageContext("arcade", pages, i, base);
    return renderImageSlideHtml({ design: "arcade", slideType: pages[i].templateSlideType, images: { primary: "/foto.jpg" }, brand, style: { ...base, ...pages[i].styleOverrides }, slideNumber: i + 1, slideCount: 5, ...page, content: { ...page.content, ...content } } as any);
  };
  test("is a cover, a level, a data page, a level and the continue screen", () => {
    expect(arcadeCarouselPages("stage")).toEqual([{ type: "cover" }, { type: "textImage", style: { arPage: "level" } }, { type: "textImage", style: { arPage: "data" } }, { type: "textImage", style: { arPage: "level" } }, { type: "closing" }]);
    expect(arcadeCarouselPages("rilis")).toEqual([{ type: "cover" }]);
    expect(pages.map((page) => arcadeKind({ arLayout: "stage", ...page.styleOverrides }, page.templateSlideType))).toEqual(["stage", "stage-level", "stage-data", "stage-level", "stage-penutup"]);
  });
  test("levels count by themselves and every page shows how far it is", () => {
    expect(at(1)).toContain(">Level 1<");
    expect(at(3)).toContain(">Level 2<");
    expect(at(3)).toContain('data-isi="4/5"');
    expect(at(0)).toContain("Geser untuk mulai");
  });
  test("the data page lights a hundred squares only for a percentage a person typed", () => {
    expect(at(2, { nkNumber: "37%" })).toContain('data-isi="37/100"');
    expect(at(2, { nkNumber: "1.200" })).not.toContain("/100");
    expect(at(2)).not.toContain('class="besar"');
    expect(arcadePageIssue("textImage", {}, { arLayout: "stage", arPage: "data" })).toBe("isi angka besarnya, atau ganti tata letak halamannya.");
    expect(arcadeNeedsPhoto("textImage", { arLayout: "stage", arPage: "data" })).toBe(false);
    expect(arcadeNeedsPhoto("textImage", { arLayout: "stage" })).toBe(true);
    expect(arcadeNeedsPhoto("closing", { arLayout: "stage" })).toBe(false);
  });
  test("the last screen asks to follow the accounts", () => {
    expect(at(4)).toMatch(/Lanjut\?[\s\S]*Follow @kabarin/);
    expect(at(4, { handle: "@satu\n@dua" })).toMatch(/Follow @satu[\s\S]*Follow @dua/);
  });
  test("checks its page style; credits go where the bottom line is one", () => {
    expect(validateEditorialStyleOverrides({ arPage: "bonus" } as any)).toBe("Tata letak halaman Arcade tidak dikenal.");
    expect([["rilis", "cover"], ["tanya", "cover"], ["stage", "cover"], ["stage", "textImage"], ["stage", "closing"]].map(([l, type]) => arcadeTakesCredit(l as any, type))).toEqual([true, false, false, true, false]);
  });
});

describe("Arcade's Reels covers", () => {
  test("are cover designs with the Arcade logo in the middle", () => {
    expect(ARCADE_REELS_COVER_IDS).toEqual(["tmpl_arcade_reels_cover", "tmpl_arcade_reels_cover_maskot"]);
    for (const id of ARCADE_REELS_COVER_IDS) {
      expect(isReelsCoverTemplate(id)).toBe(true);
      expect(reelsCoverDesign(id)).toBe("arcade");
      const html = reelsCoverHtml({ templateId: id, title: "Judul **ini**", imageUrl: "/f.jpg", logoUrl: "/logo.png", brand });
      expect(html).toContain("aspect-ratio:1080/1920");
      expect(html).toContain("logo--tengah");
      expect(html).not.toContain('class="tanda"');
    }
  });
});
