import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { buildImageOutputInput, withSourceCredit } from "../apps/web/src/lib/server/output-plan";
import { lookForOtherPage, pageLookForNewPage } from "../apps/web/src/lib/page-look";
import { lookOnto } from "../apps/web/src/lib/page-strip";
import { templateFamily } from "../apps/web/src/lib/template-groups";
import { photoLogo, photoLogoChoice, photoLogoPatch } from "../apps/web/src/lib/brand-parts";
import { editorialInputFor } from "../apps/web/src/lib/editorial-input";
import { previewDocumentHtml } from "../apps/web/src/lib/preview-document";
import { planSlides, type SlideRow } from "../apps/worker/src/bedah";
import { EMPTY_CONTENT_BRIEF } from "../packages/shared/src/content-brief";
import { resolveBrandAssets } from "../apps/image-renderer/src/brand-assets";
import { normalizeBrand, templatePreviewSample, validateBrand } from "../packages/template-engine/src";

const plan = (id: string, mode: "single" | "carousel", images: string[] = []) => buildImageOutputInput({ contentId: "c", imageMode: mode, imageTemplateId: id, sourceAssetIds: images, title: "Judul", summary: "Ringkas" });

describe("new outputs", () => {
  test("the carousel starts as its five pages; the number page takes no picture", () => {
    const slides = plan("tmpl_cahaya_kyc", "carousel", ["a", "b", "c"]).initialSlides!;
    expect(slides.map((slide) => [slide.templateSlideType, (slide.styleOverrides as any).chPage, slide.content.image])).toEqual([
      ["cover", undefined, "a"], ["textImage", "bawah", "b"], ["textImage", "angka", ""], ["textImage", "atas", "c"], ["closing", undefined, ""],
    ]);
    expect(slides[0].content.badge).toBe("");
  });
  test("more pictures add glass pages before the closing page, turn about", () => {
    const slides = plan("tmpl_cahaya_kyc", "carousel", ["a", "b", "c", "d", "e"]).initialSlides!;
    expect(slides.map((slide) => [(slide.styleOverrides as any).chPage ?? slide.templateSlideType, slide.content.image])).toEqual([
      ["cover", "a"], ["bawah", "b"], ["angka", ""], ["atas", "c"], ["bawah", "d"], ["atas", "e"], ["closing", ""],
    ]);
  });
  test("single posts start with an empty badge", () => {
    for (const id of ["tmpl_cahaya_berita", "tmpl_cahaya_berita_kaca", "tmpl_arcade_berita"]) expect(plan(id, "single", ["a"]).initialSlides![0].content).toMatchObject({ badge: "", title: "Judul", image: "a" });
  });
  test("the article's site credits only the pages whose bottom line is a credit", () => {
    const sources = (id: string, mode: "single" | "carousel") => withSourceCredit(plan(id, mode), "Variety").initialSlides!.map((slide) => slide.content.source);
    expect(sources("tmpl_cahaya_berita", "single")).toEqual(["Variety"]);
    expect(sources("tmpl_cahaya_berita_kaca", "single")).toEqual([""]);
    expect(sources("tmpl_cahaya_kyc", "carousel")).toEqual(["", "Variety", "Variety", "Variety", ""]);
    expect(sources("tmpl_arcade_berita", "single")).toEqual(["Variety"]);
  });
});

describe("page looks", () => {
  test("a new page takes the theme, the rubrik and the logo, never the arrangement or a colour", () => {
    expect(pageLookForNewPage("cahaya", { chTheme: "terang", chRubrik: "tanya", chPage: "angka", chLogo: "putih", headline: { fontFamily: "inter", color: "#FF0000", fontSize: 90 } }))
      .toEqual({ chTheme: "terang", chRubrik: "tanya", chLogo: "putih", headline: { fontFamily: "inter" } });
  });
  test("a look put on another page leaves that page's arrangement alone", () => {
    expect(lookOnto({ chTheme: "terang", chPage: "bawah" }, { chPage: "angka" }, true)).toEqual({ chTheme: "terang", chPage: "angka" });
    expect(lookOnto({ chTheme: "terang", chPage: "bawah" }, {}, true)).toEqual({ chTheme: "terang" });
    expect(lookOnto({ chTheme: "terang", chPage: "bawah" }, { chPage: "atas" }, false)).toEqual({ chTheme: "terang", chPage: "atas" });
    // Other designs keep what they had.
    expect(lookOnto({ mkTheme: "tinta" }, { mkTheme: "kertas" }, true)).toEqual({ mkTheme: "tinta" });
    expect(lookForOtherPage({ mkTheme: "tinta" })).toEqual({ mkTheme: "tinta" });
  });
});

describe("the panels", () => {
  test("each family has its own group", () => {
    expect(templateFamily("tmpl_cahaya_berita_kaca")).toBe("Cahaya");
    expect(templateFamily("tmpl_arcade_berita")).toBe("Arcade");
  });
  test("the logo block offers what the design draws", () => {
    const logo = photoLogo("cahaya");
    expect(logo.key).toBe("chLogo");
    expect(photoLogoChoice(logo, {})).toBe("auto");
    expect(photoLogoPatch(logo, "putih")).toEqual({ logoVisible: true, chLogo: "putih" });
    // Arcade: its one logo, or none.
    expect(photoLogo("arcade").choices).toHaveLength(2);
    expect(photoLogo("arcade").choices.at(-1)?.value).toBe("none");
  });
  test("template pictures use the family's own words", () => {
    expect(templatePreviewSample("tmpl_cahaya_berita_kaca", { headline: "x", category: "KULTUR", summary: "", source: "" })).toMatchObject({ category: "", summary: "8 April 2027" });
    expect(templatePreviewSample("tmpl_arcade_berita", { headline: "x", category: "KULTUR", summary: "", source: "" }).summary).toBe("Judul Game");
  });
  test("the preview draws the page's number and the brand's mascot", () => {
    const output = { config: { chLayout: "kyc", chTheme: "gelap" } };
    const page = (slide: any, itemNumber?: number) => previewDocumentHtml({ ...editorialInputFor("cahaya", { id: "s", styleOverrides: {}, ...slide }, output, []), slideNumber: 3, slideCount: 5, itemNumber }, normalizeBrand({ instagram: "@kabarin", mascotUrl: "/api/storage/branding/ws/m.png" }, "Kabarin"));
    expect(page({ templateSlideType: "textImage", content: { heading: "H", nkNumber: "42%" }, styleOverrides: { chPage: "angka" } })).toContain("<span>42%</span>");
    expect(page({ templateSlideType: "textImage", content: { heading: "H" }, styleOverrides: { chPage: "atas" } }, 2)).toMatch(/class="nomor"><span>2</);
    expect(page({ templateSlideType: "closing", content: {} })).toContain('src="/api/storage/branding/ws/m.png"');
  });
});

describe("AI copy", () => {
  const brief = {
    ...EMPTY_CONTENT_BRIEF, headline: "Trilogi **tamat**", summary: "Ringkasan.", category: "Game",
    facts: [{ label: "Judul game", value: "Judul Panjang VII" }, { label: "Tanggal rilis", value: "8 April 2027" }, { label: "Platform", value: "Switch 2, PS5, PC" }, { label: "Skor", value: "9/10" }],
    cover: { label: "Game · Kabar", title: "Trilogi **tamat**", subtitle: "Kalimat pengantar yang panjang sekali untuk satu baris." },
    pages: [{ title: "Satu", body: "Isi satu." }, { title: "Dua", body: "Isi dua." }, { title: "Tiga", body: "Isi tiga." }], cta: "Setuju?",
  } as any;
  const single = (templateId: string, data = brief) => planSlides([{ id: "s1", position: 1, templateSlideType: "cover", content: {} }], { templateId, imageMode: "single", brief: data, imageIds: ["a1"], siteName: "Variety" })[0].content;

  test("Berita Kaca takes the date and the platforms, only when the article gives them", () => {
    expect(single("tmpl_cahaya_berita_kaca")).toEqual({ title: "Trilogi **tamat**", subtitle: "8 April 2027", source: "Switch 2, PS5, PC", image: "a1" });
    expect(single("tmpl_cahaya_berita_kaca", { ...brief, facts: [] })).toEqual({ title: "Trilogi **tamat**", image: "a1" });
  });
  test("Berita and Arcade name the work, not a sentence", () => {
    expect(single("tmpl_cahaya_berita")).toEqual({ title: "Trilogi **tamat**", subtitle: "Judul Panjang VII", source: "Variety", image: "a1" });
    expect(single("tmpl_arcade_berita")).toEqual({ title: "Trilogi **tamat**", subtitle: "Judul Panjang VII", source: "Variety", image: "a1" });
    expect(single("tmpl_cahaya_berita", { ...brief, facts: [] }).subtitle).toBeUndefined();
  });

  const pages: SlideRow[] = [
    { id: "s1", position: 1, templateSlideType: "cover", content: {} },
    { id: "s2", position: 2, templateSlideType: "textImage", content: {}, styleOverrides: { chPage: "bawah" } },
    { id: "s3", position: 3, templateSlideType: "textImage", content: {}, styleOverrides: { chPage: "angka" } },
    { id: "s4", position: 4, templateSlideType: "textImage", content: {}, styleOverrides: { chPage: "atas" } },
    { id: "s5", position: 5, templateSlideType: "closing", content: {} },
  ];
  const carousel = (data: any, slides = pages) => planSlides(slides, { templateId: "tmpl_cahaya_kyc", imageMode: "carousel", brief: data, imageIds: ["a1", "a2", "a3", "a4"], siteName: "Variety" });

  test("the AI writes the sentence of a number page and leaves the number to a person", () => {
    const result = carousel({ ...brief, keyNumber: { value: "87%", sentence: "Pemain yang menamatkan gim ini." } });
    expect(result.map((slide) => slide.id)).toEqual(["s1", "s2", "s3", "s4", undefined, "s5"]);
    expect(result[2].content).toEqual({ body: "Pemain yang menamatkan gim ini.", source: "Variety" });
    expect(JSON.stringify(result)).not.toContain("87%");
    expect(JSON.stringify(result)).not.toContain("9/10");
    // The glass pages take the brief's pages and the pictures in order; an added page takes turns.
    expect(result[1].content).toMatchObject({ heading: "Satu", image: "a2" });
    expect(result[3].content).toMatchObject({ heading: "Dua", image: "a3" });
    expect(result[4]).toMatchObject({ content: { heading: "Tiga", image: "a4" }, styleOverrides: { chPage: "bawah" } });
    expect(result[5].content).toEqual({ cta: "Setuju?" });
    expect(result[0].content.badge).toBeUndefined();
  });
  test("without a key number in the article the empty number page goes; a person's page stays", () => {
    expect(carousel(brief).map((slide) => slide.id)).toEqual(["s1", "s2", "s4", undefined, "s5"]);
    const written = pages.map((slide) => (slide.id === "s3" ? { ...slide, content: { heading: "Cuma", nkNumber: "1%" } } : slide));
    expect(carousel(brief, written)[2]).toMatchObject({ id: "s3", content: { heading: "Cuma", nkNumber: "1%" } });
  });
});

describe("workspace pictures", () => {
  test("the mascot and the Arcade logo are brand uploads, embedded for the server render", async () => {
    expect(validateBrand({ mascotUrl: "https://x.com/a.png" })).toBe("Maskot: unggah gambar lewat halaman Brand.");
    expect(validateBrand({ arcadeLogoUrl: "/api/storage/branding/ws/a.svg" })).toBeNull();
    const storage = { exists: async (key: string) => key.endsWith("m.png"), get: async () => Buffer.from("png") } as any;
    const assets = await resolveBrandAssets(normalizeBrand({ mascotUrl: "/api/storage/branding/ws/m.png", arcadeLogoUrl: "/api/storage/branding/ws/gone.svg" }, "A"), storage);
    expect(assets.brand.mascotUrl).toBe(`data:image/png;base64,${Buffer.from("png").toString("base64")}`);
    expect(assets.brand.arcadeLogoUrl).toBe("");
  });
  test("both renderers refuse a number page without its number", () => {
    for (const file of ["apps/image-renderer/src/render.ts", "apps/web/src/lib/client-renderer.ts"]) expect(readFileSync(file, "utf8")).toContain("cahayaPageIssue(");
  });
});
