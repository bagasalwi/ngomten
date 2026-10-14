import { describe, expect, test } from "bun:test";
import {
  EASY_IMAGE_TEMPLATES, IMAGE_DESIGNS, RANKING_FORMATS, RANKING_LIST_ID, RANKING_STYLE_DEFAULTS, defaultRankingContent, easyCoverContent, easyFieldsFor,
  easySlideKey, formatRankingValue, getBuiltInTemplateDefaults, imageDesignForTemplate, newRankingRow, normalizeBrand, normalizeRankingContent,
  orderedRankingRows, parseRankingNumber, rankingCanvasSize, rankingContentIssue, rankingLayout, rankingSubtitleParts, renderImageSlideHtml,
  resolveRankingStyle, templateRegistry, validateEditorialStyleOverrides, validateRankingContent, validateTemplateDefaultConfig,
} from "../packages/template-engine/src";
import { buildImageOutputInput, buildRequestedOutputInputs, sourceIdsForRequest } from "../apps/web/src/lib/server/output-plan";
import { fillEmptyImageSlots } from "../packages/content-engine/src/image-slots";

const rows = (values: string[]) => values.map((value, i) => newRankingRow({ id: `r${i}`, title: `Judul ${i + 1}`, value }));
const content = (extra: Record<string, any> = {}) => ({ ...defaultRankingContent(), ...extra });

describe("Ranking List: template and defaults", () => {
  test("is an image design for single images, holding up to eight images", () => {
    const design = IMAGE_DESIGNS.find((item) => item.id === RANKING_LIST_ID);
    expect(design).toEqual({ id: "tmpl_ranking_list_images", name: "Ranking List", design: "ranking-list", allowedModes: ["single"], maxSingleSources: 8 });
    expect(imageDesignForTemplate(RANKING_LIST_ID)).toBe("ranking-list");
    expect(templateRegistry.get("ranking-list-images")?.id).toBe(RANKING_LIST_ID);
    expect(templateRegistry.get(RANKING_LIST_ID)?.slideTypes?.cover.defaultContent).toMatchObject({ title: "WEEKLY ANIME RATING", valueType: "score" });
    expect(EASY_IMAGE_TEMPLATES.some((item) => item.id === RANKING_LIST_ID)).toBe(true);
    expect(sourceIdsForRequest({ format: "single", templateId: RANKING_LIST_ID } as any, ["a", "b", "c", "d", "e", "f", "g", "h", "i"])).toHaveLength(8);
  });

  test("template defaults are 4:5 with valid ranking style keys", () => {
    const defaults = getBuiltInTemplateDefaults(RANKING_LIST_ID);
    expect(defaults).toMatchObject({ width: 1080, height: 1350, aspectRatio: "4:5", imageMode: "single" });
    expect(validateTemplateDefaultConfig(defaults)).toBeNull();
    expect(resolveRankingStyle((defaults as any).editorialStyle)).toMatchObject({ ...RANKING_STYLE_DEFAULTS, accentColor: "#F1FF32" });
  });

  test("a new list has four sample rows, or one row per image (up to six)", () => {
    const fresh = defaultRankingContent();
    expect(fresh.rows.map((row) => row.id)).toEqual(["row-1", "row-2", "row-3", "row-4"]);
    expect(fresh.rows.every((row) => row.title && row.value && !row.image)).toBe(true);
    expect(defaultRankingContent(["a", "b"]).rows.map((row) => row.image)).toEqual(["a", "b", "", ""]);
    expect(defaultRankingContent(["a", "b", "c", "d", "e", "f", "g", "h"]).rows.map((row) => row.image)).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(defaultRankingContent()).toEqual(defaultRankingContent());
    expect(Object.keys(easyCoverContent("ranking-list"))).toContain("rows");
  });

  test("normalizes stored content and another template's content", () => {
    const fromCover = normalizeRankingContent({ title: "Judul berita", image: "ast_1", badge: "KULTUR" });
    expect(fromCover.title).toBe("Judul berita");
    expect(fromCover.rows[0].image).toBe("ast_1");
    expect(fromCover.rows).toHaveLength(4);
    const clamped = normalizeRankingContent({ valueType: "nope", scoreDecimals: 7, rankStart: -3, rows: [{ cropX: 140, zoom: 9, titleFont: "comic", title: "x".repeat(200) }, null] });
    expect(clamped.valueType).toBe("score");
    expect(clamped.scoreDecimals).toBe(2);
    expect(clamped.rankStart).toBe(1);
    expect(clamped.rows[0]).toMatchObject({ id: "row-1", cropX: 100, zoom: 2.5, titleFont: "serif", showPillLeft: true });
    expect(clamped.rows[0].title).toHaveLength(60);
    expect(clamped.rows[1].id).toBe("row-2");
    expect(normalizeRankingContent({ rows: Array.from({ length: 12 }, () => ({})) }).rows).toHaveLength(8);
  });
});

describe("Ranking List: values and order", () => {
  test("parses numbers the way editors type them", () => {
    expect(parseRankingNumber("9.6")).toBe(9.6);
    expect(parseRankingNumber("9,6")).toBe(9.6);
    expect(parseRankingNumber(" 2,5 JT")).toBe(2.5);
    expect(parseRankingNumber("#3")).toBe(3);
    expect(parseRankingNumber("10/10")).toBe(10);
    expect(parseRankingNumber("tamat")).toBeNull();
  });

  test("formats scores, ranks and texts", () => {
    const list = normalizeRankingContent(content({ rows: rows(["9.6", "9", "8,25"]) }));
    const at = (c: any, i: number) => { const p = formatRankingValue(c, c.rows[i], i, c.rows.length); return `${p.prefix}|${p.main}|${p.suffix}`; };
    expect([0, 1, 2].map((i) => at(list, i))).toEqual(["|9.6|", "|9.0|", "|8.3|"]);
    const comma = { ...list, scoreDecimals: 2, scoreSeparator: ",", scoreOutOf: 10 } as any;
    expect(at(comma, 0)).toBe("|9,60|/10");
    expect(at({ ...list, scoreDecimals: 0 }, 0)).toBe("|10|");
    const rank = { ...list, valueType: "rank" } as any;
    expect([0, 1, 2].map((i) => at(rank, i))).toEqual(["#|1|", "#|2|", "#|3|"]);
    expect([0, 1, 2].map((i) => at({ ...rank, rankHash: false, rankStart: 4, rankDescending: true }, i))).toEqual(["|6|", "|5|", "|4|"]);
    const text = normalizeRankingContent(content({ valueType: "text", rows: rows(["2,5 JT", "900 RB"]) }));
    expect(at(text, 0)).toBe("|2,5 JT|");
    expect(at({ ...text, valueType: "none" }, 0)).toBe("||");
  });

  test("sorts by value high to low when asked: stable, rows without a number last", () => {
    const list = normalizeRankingContent(content({ sortMode: "value", rows: rows(["8.8", "-", "9.6", "8.8", "9,1"]) }));
    expect(orderedRankingRows(list).map((row) => row.id)).toEqual(["r2", "r4", "r0", "r3", "r1"]);
    expect(orderedRankingRows(list).map((row) => row.index)).toEqual([2, 4, 0, 3, 1]);
    expect(orderedRankingRows({ ...list, sortMode: "manual" }).map((row) => row.id)).toEqual(["r0", "r1", "r2", "r3", "r4"]);
    // Ranks follow the rows' order; sorting by value does not apply to them.
    expect(orderedRankingRows({ ...list, valueType: "rank" }).map((row) => row.id)).toEqual(["r0", "r1", "r2", "r3", "r4"]);
    const text = normalizeRankingContent(content({ valueType: "text", sortMode: "value", rows: rows(["900 RB", "2,5 JT"]) }));
    expect(orderedRankingRows(text).map((row) => row.id)).toEqual(["r0", "r1"]);
  });

  test("the subtitle splits on bullets, bars or lines", () => {
    expect(rankingSubtitleParts("WEEK 3 • SPRING •  APRIL 13-19, 2026 • IMDb")).toEqual(["WEEK 3", "SPRING", "APRIL 13-19, 2026", "IMDb"]);
    expect(rankingSubtitleParts("A | B\nC • • ")).toEqual(["A", "B", "C"]);
    expect(rankingSubtitleParts("")).toEqual([]);
    expect(rankingSubtitleParts("1•2•3•4•5•6•7•8")).toHaveLength(6);
  });
});

describe("Ranking List: layout maths", () => {
  test("rows share the space under the header evenly, a gap apart, inside the canvas", () => {
    for (const format of ["4:5", "9:16"] as const) {
      const { height, maxRows } = RANKING_FORMATS[format];
      for (const parts of [{ logos: true, subtitle: true }, { logos: false, subtitle: true }, { logos: true, subtitle: false }, { logos: false, subtitle: false }]) {
        for (let count = 2; count <= maxRows; count++) {
          for (const rowGap of [0, 14, 48]) {
            const layout = rankingLayout(count, { format, rowGap }, parts);
            expect(layout.rows).toHaveLength(count);
            const first = layout.rows[0], last = layout.rows[count - 1];
            expect(first.top).toBeGreaterThan((layout.subtitle ?? layout.title).top + (layout.subtitle ?? layout.title).height);
            layout.rows.forEach((row, i) => {
              expect(row.height).toBeCloseTo(first.height, 6);
              if (i) expect(row.top - (layout.rows[i - 1].top + layout.rows[i - 1].height)).toBeCloseTo(rowGap, 6);
            });
            expect(last.top + last.height).toBeLessThanOrEqual(height - 46 + 1e-6);
            // Even eight rows in 9:16 and six in 4:5 stay tall enough for a title, pill and value.
            expect(first.height).toBeGreaterThan(rowGap <= 14 ? 145 : 120);
            expect(layout.rowScale).toBeGreaterThanOrEqual(0.62);
            expect(layout.rowScale).toBeLessThanOrEqual(1.2);
          }
        }
      }
    }
    // The reference: four rows of about 250 px in 4:5.
    expect(rankingLayout(4, { format: "4:5", rowGap: 14 }, { logos: true, subtitle: true }).rows[0].height).toBeCloseTo(250, 0);
  });

  test("the canvas follows the format", () => {
    expect(rankingCanvasSize({})).toEqual({ width: 1080, height: 1350 });
    expect(rankingCanvasSize({ rankingFormat: "9:16" })).toEqual({ width: 1080, height: 1920 });
    expect(rankingCanvasSize({ rankingFormat: "1:1" })).toEqual({ width: 1080, height: 1350 });
  });
});

describe("Ranking List: validation", () => {
  test("render blockers come in Indonesian", () => {
    expect(rankingContentIssue(content())).toBeNull();
    expect(rankingContentIssue(content({ rows: rows(["9"]) }))).toBe("Tambahkan minimal 2 baris.");
    const eight = content({ rows: rows(["9", "9", "9", "9", "9", "9", "9", "9"]) });
    expect(rankingContentIssue(eight)).toBe("Format 4:5 memuat maksimal 6 baris. Hapus 2 baris atau pilih format 9:16.");
    expect(rankingContentIssue(eight, { rankingFormat: "9:16" })).toBeNull();
    expect(rankingContentIssue(content({ rows: rows(["9", "tinggi"]) }))).toBe("Nilai baris 2 harus angka, misalnya 9.6.");
    expect(rankingContentIssue(content({ scoreOutOf: 10, rows: rows(["9", "12"]) }))).toBe("Nilai baris 2 melebihi skala /10.");
    expect(rankingContentIssue(content({ valueType: "text", rows: rows(["2,5 JT", " "]) }))).toBe("Isi nilai baris 2.");
    expect(rankingContentIssue(content({ valueType: "rank", rows: rows(["", ""]) }))).toBeNull();
    expect(rankingContentIssue(content({ rows: [newRankingRow({ title: "A", value: "1" }), newRankingRow({ title: "  ", value: "2" })] }))).toBe("Isi judul baris 2.");
    expect(rankingContentIssue(content({ rows: [newRankingRow({ title: "A", value: "1" }), newRankingRow({ titleMode: "logo", value: "2" })] }))).toBe("Unggah logo judul untuk baris 2 atau pakai judul teks.");
  });

  test("stored content keeps to the limits and Mokusocial images", () => {
    expect(validateRankingContent(content())).toBeNull();
    expect(validateRankingContent(null)).toBe("Isi Ranking List tidak valid.");
    expect(validateRankingContent({ rows: "x" })).toBe("Baris Ranking List harus berupa daftar.");
    expect(validateRankingContent({ rows: Array.from({ length: 9 }, () => ({})) })).toBe("Ranking List memuat maksimal 8 baris.");
    expect(validateRankingContent({ title: "x".repeat(81) })).toBe("Judul maksimal 80 karakter.");
    expect(validateRankingContent({ rows: [{ pillLeft: "x".repeat(29) }] })).toBe("Label kiri baris 1 maksimal 28 karakter.");
    expect(validateRankingContent({ rows: [{ value: 9.6 }] })).toBe("Nilai baris 1 harus teks.");
    expect(validateRankingContent({ rows: [{ image: "https://example.com/a.jpg" }] })).toBe("Gambar baris 1 harus gambar dari konten ini atau unggahan Mokusocial.");
    expect(validateRankingContent({ rows: [{ image: "/api/storage/../etc/passwd" }] })).toBe("Gambar baris 1 tidak valid.");
    expect(validateRankingContent({ rows: [{ titleLogo: "/api/storage/content/x.png" }] })).toBe("Logo judul baris 1 harus diunggah lewat Mokusocial.");
    expect(validateRankingContent({ rows: [{ image: "ast_123", titleLogo: "/api/storage/branding/ws_mokultur/ranking-logo_1.png" }] })).toBeNull();
  });

  test("style keys are checked with the other page styles", () => {
    expect(validateEditorialStyleOverrides({ rankingFormat: "9:16", rankingDarken: 40, rankingAccent: "", rankingTitleUppercase: false })).toBeNull();
    expect(validateEditorialStyleOverrides({ rankingFormat: "1:1" })).toBe("Format Ranking List harus 4:5 atau 9:16.");
    expect(validateEditorialStyleOverrides({ rankingDarken: 140 })).toBe("rankingDarken harus antara 0 dan 100.");
    expect(validateEditorialStyleOverrides({ rankingBackground: "navy" })).toBe("rankingBackground harus warna hex.");
    expect(validateEditorialStyleOverrides({ rankingValueStyle: "glow" })).toBe("Gaya nilai tidak valid.");
    expect(validateEditorialStyleOverrides({ rankingRowBorder: "ya" })).toBe("rankingRowBorder harus boolean.");
    const brand = normalizeBrand({ highlight: "#00FFAA" }, "Media");
    expect(resolveRankingStyle({}, brand).accentColor).toBe("#00FFAA");
    expect(resolveRankingStyle({ rankingAccent: "#ff0000" }, brand).accentColor).toBe("#FF0000");
  });
});

describe("Ranking List: document", () => {
  const brand = normalizeBrand({ primaryLogoUrl: "/logos/a.png", primaryLogoName: "Media A", secondaryLogoUrl: "/logos/b.png", secondaryLogoName: "Media B", highlight: "#F1FF32" }, "Media");
  const render = (c: Record<string, any>, style: Record<string, any> = {}, images: any = {}) => renderImageSlideHtml({ design: "ranking-list", content: c, images, style, brand, logoUrl: "/logos/a.png", logoAltUrl: "/logos/b.png" });

  test("draws the header, every row in display order and escapes the texts", () => {
    const html = render(content({ title: "TOP **3** <b>", subtitle: "A • B", sortMode: "value", rows: [newRankingRow({ title: "Kecil & <i>", value: "7" }), newRankingRow({ title: "Besar", value: "9.5", credit: "@sumber" })] }), {}, { rows: ["/img/a.jpg", "/img/b.jpg"] });
    expect(html).toContain('data-design="ranking-list"');
    expect(html).toContain("TOP <strong>3</strong> &lt;b&gt;");
    expect(html).toContain("Kecil &amp; &lt;i&gt;");
    expect(html.indexOf("Besar")).toBeLessThan(html.indexOf("Kecil"));
    // The sorted row keeps its own still.
    expect(html.indexOf("/img/b.jpg")).toBeLessThan(html.indexOf("/img/a.jpg"));
    expect(html).toContain('<img src="/logos/a.png" alt="Media A"><span class="rl-spark"');
    expect(html).toContain("@sumber");
    expect(html).toContain("-webkit-text-stroke");
    expect(html).toContain("aspect-ratio:1080/1350");
    expect((html.match(/class="rl-row"/g) || []).length).toBe(2);
  });

  test("format, logos, fills, pills and empty values follow the options", () => {
    const nine = render(content(), { rankingFormat: "9:16", rankingLogos: "none", rankingValueStyle: "filled", rankingDesaturate: 0 });
    expect(nine).toContain("aspect-ratio:1080/1920");
    expect(nine).not.toContain('class="rl-logos"');
    expect(nine).not.toContain("-webkit-text-stroke");
    expect(nine).not.toContain('class="rl-img rl-mono"');
    expect(render(content(), { rankingLogos: "mokultur" })).not.toContain("/logos/b.png");
    const pills = render(content({ rows: [newRankingRow({ title: "A", value: "1", pillLeft: "S1", pillRight: "E2", showPillRight: false }), newRankingRow({ title: "B", value: "2" })] }));
    expect(pills).toContain('rl-pill rl-pill--one');
    expect(pills).toContain(">S1<");
    expect(pills).not.toContain(">E2<");
    expect(render(content({ valueType: "none" }))).not.toContain('<div class="rl-value"');
    expect(render(content({ subtitle: "" }))).not.toContain('<div class="rl-sub"');
    // Rows without a still get the placeholder gradient instead of a broken image.
    expect(render(content())).toContain('class="rl-empty"');
  });

  test("title logos replace the text title", () => {
    const html = render(content({ rows: [newRankingRow({ titleMode: "logo", titleLogo: "/api/storage/branding/x.png", title: "Nama", value: "9" }), newRankingRow({ title: "B", value: "8" })] }), {}, { rowLogos: ["/api/storage/branding/x.png"] });
    expect(html).toContain('<img src="/api/storage/branding/x.png" alt="Nama">');
  });

  test("every text box is fitted, with an Indonesian message when it cannot fit", () => {
    const html = render(content({ valueType: "text", rows: rows(["2,5 JT", "900 RB"]).map((row) => ({ ...row, pillLeft: "SEASON 1" })) }));
    for (const label of ["Judul terlalu panjang. Persingkat judulnya.", "Judul baris 1 terlalu panjang. Persingkat atau pakai logo judul.", "Label pil baris 1 terlalu panjang. Persingkat teksnya.", "Nilai baris 2 terlalu panjang. Persingkat teksnya."]) expect(html).toContain(label);
    expect(html).toContain('data-fit-group="value"');
    expect(html).toContain("mokusocial:layout-issue");
  });
});

describe("Ranking List: outputs", () => {
  test("a new output seeds one row per source image and no AI title", () => {
    const draft = buildImageOutputInput({ contentId: "c1", imageMode: "single", imageTemplateId: RANKING_LIST_ID, sourceAssetIds: ["a", "b", "c", "d", "e"], title: "Berita", summary: "Ringkas" });
    expect(draft.initialSlides).toHaveLength(1);
    const cover = draft.initialSlides![0].content as any;
    expect(cover.title).toBe("WEEKLY ANIME RATING");
    expect(cover.rows.map((row: any) => row.image)).toEqual(["a", "b", "c", "d", "e"]);
    const [requested] = buildRequestedOutputInputs({ contentId: "c1", requests: [{ format: "single", templateId: RANKING_LIST_ID }] as any, title: "Berita", summary: "", sourceAssetIds: ["a", "b"] });
    expect(requested.config).not.toHaveProperty("autoSeed");
    expect(requested.config).toMatchObject({ requestedAtCreate: true, imageTemplateId: RANKING_LIST_ID });
  });

  test("video frames fill empty row stills only", () => {
    const slide = { id: "s1", position: 1, content: { title: "T", rows: [{ id: "a", image: "keep" }, { id: "b", image: "" }, { id: "c" }] } };
    const [change] = fillEmptyImageSlots([slide], ["f1", "f2"]);
    expect((change.content.rows as any[]).map((row) => row.image)).toEqual(["keep", "f1", "f2"]);
    expect(fillEmptyImageSlots([{ ...slide, content: { rows: [{ image: "x" }, { image: "y" }] } }], ["f1"])).toEqual([]);
  });

  test("easy mode edits the title, the subtitle and the rows", () => {
    const fields = easyFieldsFor(RANKING_LIST_ID, "carousel");
    expect(fields.declared).toBe(true);
    expect(fields.fields.map((field) => field.key)).toEqual(["headline", "summary", "rows"]);
    expect(fields.fields.map((field) => easySlideKey(field, "cover"))).toEqual(["title", "subtitle", "rows"]);
    expect(fields.fields[2].kind).toBe("ranking");
  });
});

import { renderRankingListHtml as renderRanking, rankingLayout as layoutOf, validateRankingStyle as validateStyle, resolveRankingStyle as resolveStyle } from "../packages/template-engine/src/ranking-list";
import { EMPTY_BRAND as NO_BRAND } from "../packages/template-engine/src/brand";

describe("value outline thickness and footer", () => {
  const rows = [0, 1, 2].map((i) => ({ id: `r${i}`, title: `Judul ${i + 1}`, value: String(9 - i) }));
  const content = { title: "TOP 3", subtitle: "", valueType: "score", rows };
  const brand = { ...NO_BRAND, instagram: "@mokultur", website: "mokultur.com" };

  test("the outline thickness is adjustable and defaults to the original .034em", () => {
    expect(resolveStyle({}).valueStroke).toBe(4);
    expect(renderRanking({ content, style: {} })).toContain("-webkit-text-stroke:.034em");
    expect(renderRanking({ content, style: { rankingValueStroke: 10 } })).toContain("-webkit-text-stroke:.085em");
    expect(resolveStyle({ rankingValueStroke: 99 }).valueStroke).toBe(12);
    expect(validateStyle({ rankingValueStroke: 0 })).toContain("rankingValueStroke");
    expect(validateStyle({ rankingValueStroke: 6.5 })).toBeNull();
  });

  test("a footer is drawn by default from the brand, takes room under the rows, and can be turned off", () => {
    const withFooter = renderRanking({ content, style: {}, brand });
    expect(withFooter).toContain('class="rl-footer');
    expect(withFooter).toContain("@mokultur");
    expect(renderRanking({ content, style: { footerType: "none" }, brand })).not.toContain('class="rl-footer');
    const plain = layoutOf(3, { format: "4:5", rowGap: 14 }, { logos: false, subtitle: false });
    const footed = layoutOf(3, { format: "4:5", rowGap: 14 }, { logos: false, subtitle: false, footer: 34 });
    expect(footed.footer?.height).toBe(34);
    expect(footed.rows[0].height).toBeLessThan(plain.rows[0].height);
    expect(footed.rows.at(-1)!.top + footed.rows.at(-1)!.height).toBeLessThanOrEqual(footed.footer!.top);
  });

  test("the brand's socials footer image turns white on a dark page only", () => {
    const image = { brand, footerUrl: "/logos/footer.png" };
    expect(renderRanking({ content, style: {}, ...image })).toContain(`class="rl-footer rl-footer--light"`);
    expect(renderRanking({ content, style: { rankingBackground: "#F2F0EA" }, ...image })).not.toContain(`class="rl-footer rl-footer--light"`);
    expect(renderRanking({ content, style: { footerType: "logo-single" }, ...image, logoUrl: "/logo.png" })).not.toContain(`class="rl-footer rl-footer--light"`);
  });
});
