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
import { ARCADE_TEMPLATES, CAHAYA_TEMPLATES, EMPTY_BRAND, MASCOT_POSES, familyPage, normalizeBrand, templatePreviewSample, validateBrand } from "../packages/template-engine/src";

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
    expect(sources("tmpl_cahaya_kutipan", "single")).toEqual([""]);
    expect(sources("tmpl_cahaya_rumor", "single")).toEqual(["Variety"]);
    expect(sources("tmpl_cahaya_daftar", "carousel")).toEqual(["", "", "", "", "", ""]);
    expect(sources("tmpl_arcade_stage", "carousel")).toEqual(["", "Variety", "Variety", "Variety", ""]);
  });
  const shape = (id: string, images: string[]) => plan(id, "carousel", images).initialSlides!.map((slide) => [(slide.styleOverrides as any).chPage ?? (slide.styleOverrides as any).arPage ?? slide.templateSlideType, slide.content.image]);
  test("a Panorama gives each pair of pages one picture", () => {
    expect(shape("tmpl_cahaya_panorama", ["a", "b"])).toEqual([["cover", "a"], ["tanggal", ""], ["kisi", "b"], ["linimasa", ""], ["closing", ""]]);
    expect(shape("tmpl_cahaya_panorama", ["a", "b", "c"])).toEqual([["cover", "a"], ["tanggal", ""], ["kisi", "b"], ["linimasa", ""], ["teks", "c"], ["closing", ""]]);
    expect(shape("tmpl_cahaya_panorama", Array.from({ length: 30 }, (_, i) => `f${i}`)).length).toBe(20);
  });
  test("a list and a Stage add their own kind of page", () => {
    expect(shape("tmpl_cahaya_daftar", ["a", "b", "c", "d", "e", "f"])).toEqual([["cover", "a"], ["textImage", "b"], ["textImage", "c"], ["textImage", "d"], ["textImage", "e"], ["textImage", "f"], ["closing", ""]]);
    expect(shape("tmpl_arcade_stage", ["a", "b", "c", "d"])).toEqual([["cover", "a"], ["level", "b"], ["data", ""], ["level", "c"], ["level", "d"], ["closing", ""]]);
  });
  test("a post with two photos takes both pictures on its one page", () => {
    for (const id of ["tmpl_cahaya_dua_foto", "tmpl_arcade_versus"]) {
      const slides = plan(id, "single", ["a", "b"]).initialSlides!;
      expect(slides).toHaveLength(1);
      expect(slides[0].content).toMatchObject({ image: "a", secondaryImage: "b" });
    }
    expect(plan("tmpl_cahaya_berita", "single", ["a"]).initialSlides![0].content).not.toHaveProperty("secondaryImage");
    expect(plan("tmpl_cahaya_tanya", "single", ["a"]).initialSlides![0].content.image).toBe("");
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

describe("AI copy for the other layouts", () => {
  const brief = {
    ...EMPTY_CONTENT_BRIEF, headline: "Trilogi **tamat**", summary: "Kalimat satu. Kalimat dua.", category: "Game",
    facts: [
      { label: "Judul game", value: "Judul Panjang VII" }, { label: "Tanggal rilis", value: "8 April 2027" }, { label: "Platform", value: "Switch 2, PS5, Xbox dan PC" },
      { label: "Diumumkan di", value: "Pameran Game 2026" }, { label: "2024", value: "Bagian kedua" }, { label: "Bagian pertama", value: "2020" }, { label: "Skor Metacritic", value: "92" }, { label: "Nilai pengguna", value: "2021" },
    ],
    quotes: [{ text: "Ini yang terakhir.", by: "Nama Sutradara" }],
    cover: { label: "Game · Kabar", title: "Trilogi **tamat**", subtitle: "Pengantar." },
    pages: [{ title: "Satu", body: "Isi satu." }, { title: "Dua", body: "Isi dua." }], cta: "Setuju?",
  } as any;
  const one = (templateId: string, data = brief, images = ["a1", "a2"]) => planSlides([{ id: "s1", position: 1, templateSlideType: "cover", content: {} }], { templateId, imageMode: "single", brief: data, imageIds: images, siteName: "Variety" })[0].content;
  const title = "Trilogi **tamat**";

  test("each layout gets what the article says, in its own fields", () => {
    expect(one("tmpl_cahaya_berita_maskot")).toEqual({ title, subtitle: "Switch 2, PS5, Xbox dan PC", source: "Variety", image: "a1" });
    expect(one("tmpl_cahaya_tanggal")).toEqual({ title: "Judul Panjang VII", subtitle: "8 April 2027", source: "Variety", image: "a1" });
    expect(one("tmpl_cahaya_kronologi")).toEqual({ title, stats: [{ value: "2020", label: "Bagian pertama" }, { value: "2024", label: "Bagian kedua" }], source: "Variety", image: "a1" });
    expect(one("tmpl_cahaya_dua_foto")).toEqual({ title, subtitle: "Judul Panjang VII", source: "Variety", image: "a1", secondaryImage: "a2" });
    expect(one("tmpl_cahaya_ringkasan")).toEqual({ title, subtitle: "Kalimat satu. Kalimat dua.", nkExtra: "Rilis 8 April 2027", source: "Variety", image: "a1" });
    expect(one("tmpl_cahaya_kutipan")).toEqual({ title: "Ini yang terakhir.", subtitle: "Nama Sutradara", image: "a1" });
    expect(one("tmpl_cahaya_rumor")).toEqual({ title, source: "Variety", image: "a1" });
    expect(one("tmpl_cahaya_tanya")).toEqual({ title });
    expect(one("tmpl_arcade_rilis")).toEqual({ title: "Judul Panjang VII", subtitle: "8 April 2027", badge: "Pameran Game 2026", stats: ["Switch 2", "PS5", "Xbox", "PC"].map((label) => ({ value: "", label })), source: "Variety", image: "a1" });
    expect(one("tmpl_arcade_versus")).toEqual({ title, badge: "Judul Panjang VII", source: "Variety", image: "a1", secondaryImage: "a2" });
  });
  test("nothing in the article leaves the field empty: no quote is made up of a headline", () => {
    const bare = { ...brief, facts: [], quotes: [] };
    expect(one("tmpl_cahaya_kutipan", bare)).toEqual({ image: "a1" });
    expect(one("tmpl_cahaya_kronologi", bare)).toEqual({ title, source: "Variety", image: "a1" });
    expect(one("tmpl_arcade_rilis", bare)).toEqual({ title, source: "Variety", image: "a1" });
  });
  test("a score, a rating or a verdict is never the AI's, in any layout", () => {
    for (const id of ["tmpl_cahaya_ulasan", "tmpl_arcade_ulasan"]) {
      const content = one(id);
      expect(content.title).toBe("Judul Panjang VII");
      for (const key of ["nkNumber", "stats", "subtitle", "badge"]) expect([id, key, content[key]]).toEqual([id, key, undefined]);
    }
    for (const template of [...CAHAYA_TEMPLATES, ...ARCADE_TEMPLATES]) {
      const filled = JSON.stringify(planSlides([{ id: "s1", position: 1, templateSlideType: "cover", content: {} }], { templateId: template.id, imageMode: template.modes[0], brief: { ...brief, keyNumber: { value: "92", sentence: "Skor rata-rata dari kritikus." } }, imageIds: [], siteName: "Variety" }));
      for (const never of ["92", "2021", "kritikus"]) expect([template.id, never, filled.includes(never)]).toEqual([template.id, never, false]);
      expect([template.id, filled.includes("nkNumber")]).toEqual([template.id, false]);
    }
  });

  const deck = (id: string, data = brief, images = ["a1", "a2", "a3", "a4"]) => {
    const slides = plan(id, "carousel").initialSlides!.map((slide, index): SlideRow => ({ id: `s${index + 1}`, position: index + 1, templateSlideType: slide.templateSlideType, content: index ? slide.content : { ...slide.content, title: "" }, styleOverrides: slide.styleOverrides }));
    return planSlides(slides, { templateId: id, imageMode: "carousel", brief: data, imageIds: images, siteName: "Variety" });
  };
  test("a Panorama's date, list and timeline come from the facts; the pictures go to the pairs", () => {
    const pages = deck("tmpl_cahaya_panorama");
    expect(pages.map((page) => [page.id ?? page.styleOverrides?.chPage, page.content.image || ""])).toEqual([["s1", "a1"], ["s2", ""], ["s3", "a2"], ["s4", ""], ["teks", "a3"], ["teks", ""], ["s5", ""]]);
    expect(pages[1].content).toMatchObject({ heading: "Tanggal rilis", body: "8 April 2027" });
    expect(pages[2].content.stats).toEqual(["Switch 2", "PS5", "Xbox", "PC"].map((label) => ({ value: "", label })));
    expect(pages[3].content.stats).toEqual([{ value: "2020", label: "Bagian pertama" }, { value: "2024", label: "Bagian kedua" }]);
    expect(pages[4].content).toMatchObject({ heading: "Satu", body: "Isi satu." });
    // Without those facts the three pages go, and the pairs close up.
    expect(deck("tmpl_cahaya_panorama", { ...brief, facts: [] }).map((page) => [page.id ?? page.styleOverrides?.chPage, page.content.image || ""])).toEqual([["s1", "a1"], ["teks", ""], ["teks", "a2"], ["s5", ""]]);
  });
  test("a list's items and a Stage's levels take the brief's pages; the data page waits for its number", () => {
    const list = deck("tmpl_cahaya_daftar");
    expect(list.map((page) => page.content.heading ?? page.templateSlideType)).toEqual(["cover", "Satu", "Dua", "closing"]);
    expect(list[1].content.source || "").toBe("");
    const stage = deck("tmpl_arcade_stage", { ...brief, keyNumber: { value: "87%", sentence: "Pemain yang menamatkan gim ini." } });
    expect(stage.map((page) => page.content.heading || page.content.body || page.templateSlideType)).toEqual(["cover", "Satu", "Pemain yang menamatkan gim ini.", "Dua", "closing"]);
    expect(JSON.stringify(stage)).not.toContain("87%");
    expect(stage.at(-1)!.content.cta || "").toBe("");
  });
  test("a picture a person placed is not used twice", () => {
    const rows = plan("tmpl_cahaya_daftar", "carousel").initialSlides!.map((slide, index): SlideRow => ({ id: `s${index + 1}`, position: index + 1, templateSlideType: slide.templateSlideType, content: index === 0 ? { title: "Punyaku", image: "a2" } : slide.content, styleOverrides: slide.styleOverrides }));
    const pages = planSlides(rows, { templateId: "tmpl_cahaya_daftar", imageMode: "carousel", brief, imageIds: ["a1", "a2", "a3"], siteName: "" });
    expect(pages.slice(0, 3).map((page) => page.content.image)).toEqual(["a2", "a1", "a3"]);
    expect(pages[0].content.title).toBe("Punyaku");
  });
});

describe("the template bank", () => {
  test("the migration and the starter list hold every template as the registry draws it", async () => {
    const root = new URL("../packages/database/", import.meta.url);
    const sql = await Bun.file(new URL("drizzle/0052_cahaya_arcade.sql", root)).text();
    const seed = await Bun.file(new URL("seeds/templates.json", root)).json();
    for (const template of [...CAHAYA_TEMPLATES, ...ARCADE_TEMPLATES]) {
      const { id, name, slug, dimensions: { height }, modes: [mode] } = template;
      expect(sql).toContain(`('${id}', '${name}', '${slug}', 'carousel', 1, 'html',\n    JSON_OBJECT('width', 1080, 'height', ${height}, `);
      expect(seed.templates.find((entry: any) => entry.id === id)).toMatchObject({ name, slug, defaultConfig: { width: 1080, height, imageMode: mode }, schema: { slideTypes: mode === "carousel" ? ["cover", "textImage", "closing"] : ["cover"] } });
    }
    expect((sql.match(/^ {2}\('tmpl_/gm) || []).length).toBe(CAHAYA_TEMPLATES.length + ARCADE_TEMPLATES.length);
  });
});

describe("page looks between pages", () => {
  test("an arrangement and a pose stay with their page", () => {
    expect(lookOnto({ chTheme: "terang", chPage: "angka", chPose: "tawa" }, { chPage: "atas" }, true)).toEqual({ chTheme: "terang", chPage: "atas" });
    expect(lookOnto({ arRubrik: "kyc", arPage: "data" }, {}, true)).toEqual({ arRubrik: "kyc" });
    expect(pageLookForNewPage("arcade", { arRubrik: "tanya", arPage: "data", chPose: "tawa", logoScale: 1.2 })).toEqual({ arRubrik: "tanya", logoScale: 1.2 });
  });
  test("the preview draws a page with what its carousel gives it", () => {
    const slide = { id: "s2", templateSlideType: "textImage", content: { heading: "Dua", stats: [{ value: "", label: "Jakarta" }] }, styleOverrides: { chPage: "kisi" } };
    const output = { config: { editorialStyle: { chLayout: "panorama" } } };
    const html = previewDocumentHtml({ ...editorialInputFor("cahaya", { ...slide, content: { ...slide.content, image: "/foto.jpg" } }, output, []), panorama: { part: "kanan", owner: 0, step: 1 } }, EMPTY_BRAND);
    expect(html).toContain("Jakarta");
    expect(html).toContain("/foto.jpg");
    const score = previewDocumentHtml(editorialInputFor("arcade", { id: "a", templateSlideType: "cover", content: { title: "Judul", nkNumber: "8,5", image: "/foto.jpg" }, styleOverrides: { arLayout: "ulasan" } }, {}, []), EMPTY_BRAND);
    expect(score).toContain(">8,5<");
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
  test("every pose and the white logo are embedded too", async () => {
    const storage = { exists: async () => true, get: async () => Buffer.from("png") } as any;
    const keys = [...MASCOT_POSES.map((pose) => pose.key), "monoLogoUrl", "arcadeLogoUrl", "primaryLogoDarkUrl", "secondaryLogoDarkUrl"] as const;
    const assets = await resolveBrandAssets(normalizeBrand(Object.fromEntries(keys.map((key) => [key, `/api/storage/branding/ws/${key}.png`])), "A"), storage);
    for (const key of keys) expect([key, assets.brand[key].startsWith("data:image/png;base64,")]).toEqual([key, true]);
  });
  test("a page of the two families says whether it needs a photo, a second one, and what stops its render", () => {
    expect(familyPage("stiker", "cover", {})).toBeNull();
    expect(familyPage("cahaya", "cover", { chLayout: "berita" })).toMatchObject({ needsPhoto: true, secondPhoto: false });
    expect(familyPage("cahaya", "cover", { chLayout: "duafoto" })).toMatchObject({ needsPhoto: true, secondPhoto: true });
    expect(familyPage("arcade", "cover", { arLayout: "versus" })).toMatchObject({ needsPhoto: true, secondPhoto: true });
    expect(familyPage("arcade", "textImage", { arLayout: "stage", arPage: "data" })).toMatchObject({ needsPhoto: false, secondPhoto: false });
    expect(familyPage("arcade", "cover", { arLayout: "ulasan" })!.issue({})).toContain("AI tidak mengisi skor");
    expect(familyPage("cahaya", "textImage", { chLayout: "kyc", chPage: "angka" })!.issue({})).toContain("isi angka besarnya");
    expect(familyPage("cahaya", "textImage", { chLayout: "kyc", chPage: "angka" })!.issue({ nkNumber: "1%" })).toBeNull();
  });
  test("both renderers use that and the page's place in the carousel", () => {
    for (const file of ["apps/image-renderer/src/render.ts", "apps/web/src/lib/client-renderer.ts"]) {
      const source = readFileSync(file, "utf8");
      expect(source).toContain("familyPage(");
      expect(source).toContain("pageContext(");
    }
  });
});
