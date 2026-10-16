import { describe, expect, test } from "bun:test";
import {
  EASY_FIELDS, FACTS_MAX, REELS_DESIGNS, REELS_DESIGN_DEFAULTS, REELS_DESIGN_FIELDS, QUOTE_MAX_UNITS, brandKitFamilyFor, brandRenderAssets, compareState, comparePlayback, compareVsBox,
  factTimeline, getBuiltInTemplateDefaults, isReelsCompare, isReelsDesign, isReelsFacts, isReelsQuote, pickTemplateDefaultConfig, quoteCreditLine, quoteRevealTimes, quoteTokens, quoteUnits,
  reelsClips, reelsCoverCrop, reelsDesignDuration, reelsDesignFonts, reelsDesignInputs, reelsDesignParts, reelsDesignVideoFilter, reelsUnitAnimations, renderReelsDesignHtml, resolveReelsDesign,
  resolveTemplateConfig, templateIdForSlug, templateRegistry, templateSlug, unitOpacity, validateReelsDesign, validateTemplateDefaultConfig, EMPTY_BRAND, normalizeBrand,
} from "../packages/template-engine/src";
import { VIDEO_OUTPUT_TEMPLATES } from "../apps/web/src/lib/output-formats";
import { reelsDesignDragPatch, reelsDesignEdgePatch, reelsDesignSizePatch, reelsDesignPartForGroup } from "../apps/web/src/lib/reels-design-edit";
import { MOKULTUR } from "./helpers/mokultur-brand";

const quote = (extra: Record<string, unknown> = {}) => resolveReelsDesign({ layoutStyle: "reels-quote", quoteText: "Kalau besok kota ini hilang, aku mau mengingat senjanya.", quoteOriginal: "明日この街が消えても、夕焼けだけは覚えていたい。", quoteCharacter: "Aoi", quoteSeries: "Kota Senja", quoteEpisode: "7", ...extra });
const compare = (extra: Record<string, unknown> = {}) => resolveReelsDesign({ layoutStyle: "reels-compare", headline: "Trailer 1 vs Trailer 2: **apa yang berubah?**", caption: "Palet warna lebih gelap.", secondaryAssetId: "ast_b", ...extra });
const fact = (title: string, extra: Record<string, unknown> = {}) => ({ title, body: "Isi.", source: "Sumber", seconds: null, ...extra });
const facts = (list = [fact("Satu"), fact("Dua"), fact("Tiga")], extra: Record<string, unknown> = {}) => resolveReelsDesign({ layoutStyle: "reels-facts", facts: list, ...extra });
const WORDS = [{ start: 1, end: 1.5, text: "明日" }, { start: 1.5, end: 2, text: "この街が" }, { start: 2, end: 3, text: "消えても" }];

describe("reels designs: registry and template bank", () => {
  test("three bank templates with neutral ids and slugs", () => {
    expect(REELS_DESIGNS.map((d) => [d.kind, d.id, d.slug])).toEqual([
      ["quote", "tmpl_reels_quote", "reels-quote"], ["compare", "tmpl_reels_compare", "reels-compare"], ["facts", "tmpl_reels_facts", "reels-facts"],
    ]);
    for (const design of REELS_DESIGNS) {
      expect(templateRegistry.get(design.slug)).toMatchObject({ id: design.id, type: "video", renderer: "html", dimensions: { width: 1080, height: 1920 } });
      expect([templateIdForSlug(design.slug), templateSlug(design.id), isReelsDesign(design.id), isReelsDesign(design.slug)]).toEqual([design.id, design.slug, true, true]);
      expect(VIDEO_OUTPUT_TEMPLATES.some((t) => t.id === design.id)).toBe(true);
      expect(EASY_FIELDS[design.id].length).toBeGreaterThanOrEqual(3);
      // Brand kits do not apply; their look is the template's and the workspace brand's.
      expect(brandKitFamilyFor({ type: "video", templateId: design.id, config: {} })).toBeNull();
    }
    expect([isReelsQuote("tmpl_reels_quote"), isReelsCompare("reels-compare"), isReelsFacts("tmpl_reels_facts"), isReelsDesign("mokultur-highlight")]).toEqual([true, true, true, false]);
  });

  test("defaults: valid, 1080 × 1920, per-output texts left out of the template default", () => {
    for (const design of REELS_DESIGNS) {
      const defaults = REELS_DESIGN_DEFAULTS[design.kind];
      expect(validateReelsDesign(defaults)).toBeNull();
      expect([defaults.width, defaults.height, defaults.aspectRatio, defaults.layoutStyle]).toEqual([1080, 1920, "9:16", design.slug]);
      const built = getBuiltInTemplateDefaults(design.id);
      expect(built.layoutStyle).toBe(design.slug);
      for (const key of ["quoteText", "quoteTiming", "headline", "secondaryAssetId", "facts", "labelA"]) expect(built[key]).toBeUndefined();
      // Design fields can be saved as the workspace default and pass its validation.
      const picked = pickTemplateDefaultConfig({ ...defaults, quoteText: "x", facts: [] });
      expect(picked.quoteText).toBeUndefined();
      expect(picked.facts).toBeUndefined();
      expect(validateTemplateDefaultConfig(picked)).toBeNull();
    }
    expect(REELS_DESIGN_DEFAULTS.facts.facts).toHaveLength(2);
    expect(REELS_DESIGN_DEFAULTS.compare.playbackMode).toBe("together");
    expect(REELS_DESIGN_DEFAULTS.quote.quoteFont).toBe("Noto Serif JP");
  });

  test("the workspace brand's highlight is the yellow of Quote and Compare; Facts keeps its purple", () => {
    const seputar = normalizeBrand({ highlight: "#a78bfa" }, "Seputar");
    expect(resolveReelsDesign({ layoutStyle: "reels-quote" }, undefined, seputar).accentColor).toBe("#A78BFA");
    expect(resolveReelsDesign({ layoutStyle: "reels-compare" }, undefined, seputar)).toMatchObject({ highlightColor: "#A78BFA", labelBBg: "#A78BFA" });
    expect(resolveReelsDesign({ layoutStyle: "reels-facts" }, undefined, seputar).accentColor).toBe("#6B3FA0");
    expect(resolveTemplateConfig("tmpl_reels_quote", undefined, undefined, MOKULTUR).accentColor).toBe("#F1FF32");
    expect(resolveReelsDesign({ layoutStyle: "reels-quote" }, undefined, EMPTY_BRAND).accentColor).toBe("#F1FF32");
  });
});

describe("reels designs: validation", () => {
  test("field ranges, colours, choices and the fixed canvas", () => {
    expect(validateReelsDesign(null)).toBe("Konfigurasi template reels tidak valid.");
    expect(validateReelsDesign({ layoutStyle: "nope" })).toBe("Template reels tidak dikenal.");
    expect(validateReelsDesign(quote({ quoteSize: 500 }))).toBe("Ukuran kutipan (px): nilai harus 24–120.");
    expect(validateReelsDesign(quote({ accentColor: "yellow" }))).toBe("Warna aksen: gunakan warna hex enam digit.");
    expect(validateReelsDesign(quote({ quoteFont: "Comic Sans" }))).toBe("Font kutipan: pilihan tidak valid.");
    expect(validateReelsDesign(quote({ width: 1080, height: 1350, aspectRatio: "4:5" }))).toBe("Template ini menggunakan ukuran tetap 1080 × 1920 (9:16).");
    expect(validateReelsDesign(quote({ textX: 600, textWidth: 600 }))).toBe("Teks kutipan keluar dari kanvas. Kurangi lebar atau jarak kiri.");
    // The ranges keep at least part of a frame on the canvas, even at the extremes.
    expect(validateReelsDesign(quote({ boxX: 540, boxWidth: 300, boxTop: 1800 }))).toBeNull();
    expect(validateReelsDesign(compare({ playbackMode: "loop" }))).toBe("Mode putar: pilihan tidak valid.");
    expect(validateReelsDesign(compare({ headlineX: 200 }))).toBe("Judul keluar dari kanvas. Kurangi lebar atau geseran judul.");
    expect(validateReelsDesign(compare({ labelA: "x".repeat(31) }))).toBe("Label A: teks maksimal 30 karakter.");
    expect(validateReelsDesign(facts(undefined, { cardX: 100 }))).toBe("Kartu keluar dari kanvas. Kurangi lebar atau geseran kartu.");
  });

  test("quote timing and texts", () => {
    expect(validateReelsDesign(quote({ quoteText: "x".repeat(301) }))).toBe("Kutipan: teks maksimal 300 karakter.");
    expect(validateReelsDesign(quote({ quoteTiming: { start: 2, end: 1 } }))).toBe("Waktu kutipan tidak valid.");
    expect(validateReelsDesign(quote({ quoteTiming: { start: 1, end: 3, words: [{ start: 1, end: 0.5, text: "x" }] } }))).toBe("Waktu kata kutipan tidak valid.");
    expect(validateReelsDesign(quote({ quoteTiming: { start: 1, end: 3, words: WORDS, text: "明日この街が消えても", language: "ja" } }))).toBeNull();
    expect(validateReelsDesign(quote({ quoteOffset: 11 }))).toBe("Geser waktu kutipan harus -10–10 detik.");
    expect(validateReelsDesign(quote({ quoteText: " " }))).toBeNull();
    expect(validateReelsDesign(quote({ quoteText: " " }), { forRender: true })).toBe("Isi kutipan sebelum render.");
  });

  test("Compare needs media B to render", () => {
    expect(validateReelsDesign(compare({ secondaryAssetId: "" }))).toBeNull();
    expect(validateReelsDesign(compare({ secondaryAssetId: "" }), { forRender: true })).toBe("Pilih media B sebelum render.");
    expect(validateReelsDesign(compare(), { forRender: true })).toBeNull();
  });

  test("facts: 2–5, limits, and a title, a source and no unchecked AI draft to render", () => {
    expect(validateReelsDesign(facts([fact("Satu")]))).toBe("Isi 2–5 fakta.");
    expect(validateReelsDesign(facts(Array.from({ length: FACTS_MAX + 1 }, (_, i) => fact(`F${i}`))))).toBe("Isi 2–5 fakta.");
    expect(validateReelsDesign(facts([fact("Satu"), fact("x".repeat(121))]))).toBe("Judul fakta #2 maksimal 120 karakter.");
    expect(validateReelsDesign(facts([fact("Satu"), fact("Dua", { seconds: 0.2 })]))).toBe("Durasi fakta #2 harus 0.5–60 detik, atau otomatis.");
    expect(validateReelsDesign(facts([fact("Satu"), fact("Dua", { source: "<b>" })]))).toBe("Sumber fakta #2 tidak boleh berisi < atau >.");
    const unsourced = facts([fact("Satu"), fact("Dua", { source: " " })]);
    expect(validateReelsDesign(unsourced)).toBeNull();
    expect(validateReelsDesign(unsourced, { forRender: true })).toBe("Fakta #2 belum punya sumber. Isi sumbernya sebelum render.");
    expect(validateReelsDesign(facts([fact(""), fact("Dua")]), { forRender: true })).toBe("Isi judul fakta #1 sebelum render.");
    expect(validateReelsDesign(facts([fact("Satu", { draft: true }), fact("Dua")]), { forRender: true })).toBe("Fakta #1 masih draf dari AI. Periksa isinya lalu tandai sudah diperiksa sebelum render.");
    expect(validateReelsDesign(facts(), { forRender: true, duration: 9 })).toBeNull();
    expect(validateReelsDesign(facts([fact("Satu", { seconds: 5 }), fact("Dua", { seconds: 5 }), fact("Tiga")]), { duration: 9 })).toBe("Durasi fakta tidak muat di video 9.0 detik. Kurangi durasi fakta atau jumlah fakta.");
  });

  test("easy fields stay inside what the templates accept", () => {
    for (const design of REELS_DESIGNS) {
      const longest = Object.fromEntries(EASY_FIELDS[design.id].filter((f) => f.kind === "text" || f.kind === "textarea").map((f) => [f.key, "x".repeat(f.maxLength!)]));
      expect(validateReelsDesign({ ...REELS_DESIGN_DEFAULTS[design.kind], ...longest })).toBeNull();
      for (const field of EASY_FIELDS[design.id].filter((f) => f.kind === "text" || f.kind === "textarea")) {
        expect(validateReelsDesign({ ...REELS_DESIGN_DEFAULTS[design.kind], [field.key]: "x".repeat(field.maxLength! + 1) }), field.key).not.toBeNull();
      }
    }
    expect(EASY_FIELDS.tmpl_reels_facts.find((f) => f.key === "facts")?.kind).toBe("facts");
  });
});

describe("reels designs: quote reveal", () => {
  test("words, CJK characters and line breaks as tokens", () => {
    expect(quoteTokens("Kalau  besok\nkota")).toEqual([{ text: "Kalau", sep: "" }, { text: "besok", sep: " " }, { text: "kota", sep: "\n" }]);
    expect(quoteTokens("明日、街が").map((t) => t.text)).toEqual(["明", "日、", "街", "が"]);
    expect(quoteTokens("").length).toBe(0);
    const long = quoteTokens(Array.from({ length: 70 }, (_, i) => `w${i}`).join(" "));
    expect(quoteUnits(long).length).toBeLessThanOrEqual(QUOTE_MAX_UNITS);
    expect(quoteUnits(long).flat()).toEqual(long.map((_, i) => i));
  });

  test("the same words as the spoken line take their own times", () => {
    const c = quote({ quoteText: "明日 この街が 消えても", quoteTiming: { start: 1, end: 3, words: WORDS } });
    expect(quoteTokens(c.quoteText).length).toBe(10);
    // Characters of "この街が" are tokens; the words do not match one to one, so the pace is shared.
    const same = quote({ quoteText: "Kalau besok kota", quoteTiming: { start: 1, end: 3, words: [{ start: 1, end: 1.4, text: "Kalau" }, { start: 1.4, end: 2, text: "besok" }, { start: 2.2, end: 3, text: "kota" }] } });
    expect(quoteRevealTimes(same)).toEqual([1, 1.4, 2.2]);
    expect(quoteRevealTimes({ ...same, quoteOffset: -0.5 })).toEqual([0.5, 0.9, 1.7]);
  });

  test("a translation follows the dialogue's pace by characters", () => {
    const times = quoteRevealTimes(quote({ quoteTiming: { start: 1, end: 3, words: WORDS } }))!;
    expect(times).toHaveLength(9);
    expect(times[0]).toBe(1);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    // "senjanya." starts after 38 of 46 letters: 8.26 of the 10 spoken characters, inside "消えても".
    expect(times[8]).toBeCloseTo(2.565, 2);
    expect(Math.max(...times)).toBeLessThan(3);
  });

  test("whole without word timings or with the reveal off", () => {
    expect(quoteRevealTimes(quote())).toBeNull();
    expect(quoteRevealTimes(quote({ quoteTiming: { start: 1, end: 3 } }))).toBeNull();
    expect(quoteRevealTimes(quote({ quoteReveal: false, quoteTiming: { start: 1, end: 3, words: WORDS } }))).toBeNull();
    expect(reelsUnitAnimations(quote(), 10)).toEqual([]);
  });

  test("each word fades in over revealFade, as ffmpeg's alpha fade", () => {
    const [first] = reelsUnitAnimations(quote({ quoteTiming: { start: 1, end: 3, words: WORDS }, revealFade: 0.4 }), 10);
    expect(first).toEqual({ id: "rd-unit-0", inStart: 1, inDuration: 0.4, outStart: null, outDuration: 0 });
    expect([unitOpacity(first, 0.9), unitOpacity(first, 1.2), unitOpacity(first, 1.4), unitOpacity(first, 9)]).toEqual([0, 0.5, 1, 1]);
    const [step] = reelsUnitAnimations(quote({ quoteTiming: { start: 1, end: 3, words: WORDS }, revealFade: 0 }), 10);
    expect([unitOpacity(step, 0.99), unitOpacity(step, 1)]).toEqual([0, 1]);
  });

  test("the credit line", () => {
    expect(quoteCreditLine(quote())).toBe("Aoi · Kota Senja, Episode 7");
    expect(quoteCreditLine(quote({ quoteEpisode: "" }))).toBe("Aoi · Kota Senja");
    expect(quoteCreditLine(quote({ quoteCharacter: "", quoteSeries: "" }))).toBe("Episode 7");
  });
});

describe("reels designs: fact timing", () => {
  test("even split by default, fixed durations first, the last to the end", () => {
    expect(factTimeline(facts(), 9)).toEqual([{ start: 0, end: 3 }, { start: 3, end: 6 }, { start: 6, end: 9 }]);
    expect(factTimeline(facts([fact("A", { seconds: 2 }), fact("B"), fact("C")]), 10)).toEqual([{ start: 0, end: 2 }, { start: 2, end: 6 }, { start: 6, end: 10 }]);
    expect(factTimeline(facts([fact("A", { seconds: 2 }), fact("B", { seconds: 2 })]), 10)).toEqual([{ start: 0, end: 2 }, { start: 2, end: 10 }]);
    expect(typeof factTimeline(facts([fact("A", { seconds: 6 }), fact("B", { seconds: 6 }), fact("C", { seconds: 1 })]), 10)).toBe("string");
  });

  test("contents fade out before each change and in after it, never overlapping", () => {
    const list = reelsUnitAnimations(facts(undefined, { factTransition: 0.4 }), 9);
    expect(list).toEqual([
      { id: "rd-unit-0", inStart: null, inDuration: 0, outStart: 2.8, outDuration: 0.2 },
      { id: "rd-unit-1", inStart: 3, inDuration: 0.2, outStart: 5.8, outDuration: 0.2 },
      { id: "rd-unit-2", inStart: 6, inDuration: 0.2, outStart: null, outDuration: 0 },
    ]);
    for (const t of [0, 2.9, 3, 3.1, 4, 6.05, 8.9]) {
      const shown = list.map((a) => unitOpacity(a, t));
      expect(shown.filter((o) => o > 0).length).toBeLessThanOrEqual(1);
    }
    expect(list.map((a) => unitOpacity(a, 4))).toEqual([0, 1, 0]);
    const cut = reelsUnitAnimations(facts(undefined, { factTransition: 0 }), 9);
    expect(cut.map((a) => unitOpacity(a, 2.999))).toEqual([1, 0, 0]);
    expect(cut.map((a) => unitOpacity(a, 3))).toEqual([0, 1, 0]);
  });
});

describe("reels designs: Compare playback", () => {
  const a = { duration: 6, isVideo: true, hasAudio: true }, b = { duration: 4, isVideo: true, hasAudio: false };
  test("Bersamaan: A's length; Bergantian: A then B, at most 180 s", () => {
    expect(comparePlayback(compare(), a, b)).toEqual({ duration: 6, sequence: false, switchAt: 6 });
    expect(comparePlayback(compare({ playbackMode: "sequence" }), a, b)).toEqual({ duration: 10, sequence: true, switchAt: 6 });
    expect(reelsDesignDuration(compare({ playbackMode: "sequence" }), { duration: 150, isVideo: true }, { duration: 100, isVideo: true })).toBe(180);
    expect(reelsDesignDuration(quote(), { duration: 400, isVideo: true })).toBe(180);
  });
  test("the media time of each clip and the waiting one darkened", () => {
    const together = compare();
    const p = comparePlayback(together, a, b);
    expect(compareState(together, p, 5, b)).toMatchObject({ a: 5, b: 4, dimA: 0, dimB: 0 });
    const seq = compare({ playbackMode: "sequence", dimInactive: 0.5 });
    const q = comparePlayback(seq, a, b);
    expect(compareState(seq, q, 2, b)).toMatchObject({ a: 2, b: 0, dimA: 0, dimB: 0.5, playing: "a" });
    expect(compareState(seq, q, 8, b)).toMatchObject({ a: 6, b: 2, dimA: 0.5, dimB: 0, playing: "b" });
  });
  test("frames, the VS between them and the default labels", () => {
    const [frameA, frameB] = reelsClips(compare());
    expect([frameA.box, frameB.box]).toEqual([{ left: 0, top: 350, width: 1080, height: 640 }, { left: 0, top: 1010, width: 1080, height: 640 }]);
    expect(compareVsBox(compare())).toEqual({ left: 450, top: 930, width: 180, height: 140 });
    expect([REELS_DESIGN_DEFAULTS.compare.labelA, REELS_DESIGN_DEFAULTS.compare.labelB]).toEqual(["TRAILER 1", "TRAILER 2"]);
  });
});

describe("reels designs: overlay HTML", () => {
  const assets = brandRenderAssets(MOKULTUR);
  test("script-free, local fonts only, the brand's logos and footer", () => {
    for (const c of [quote(), compare(), facts()]) {
      const html = renderReelsDesignHtml(c, "all", assets);
      expect(html).not.toContain("<script");
      expect(html).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
      expect(html).toContain("/fonts/InterVariable.woff2");
      expect(html).toContain('src="/logos/logo-mokultur.png"');
      expect(html).toContain('src="/logos/logo-ngobrolin.png"');
    }
    expect(renderReelsDesignHtml(facts(), "over", assets)).toContain('src="/logos/footer-mokultur.png"');
    expect(renderReelsDesignHtml(quote(), "all", brandRenderAssets(EMPTY_BRAND))).not.toContain("<img");
  });
  test("fonts: Noto Serif JP for the quote, Oswald for VS, Noto Sans JP only for Japanese text", () => {
    expect(reelsDesignFonts(quote())).toEqual(["Noto Serif JP", "Noto Sans JP"]);
    expect(reelsDesignFonts(quote({ quoteOriginal: "", quoteFont: "Inter" }))).toEqual(["Noto Serif JP"]);
    expect(reelsDesignFonts(compare())).toEqual(["Oswald"]);
    expect(reelsDesignFonts(compare({ caption: "予告" }))).toEqual(["Oswald", "Noto Sans JP"]);
    expect(reelsDesignFonts(facts())).toEqual([]);
    const html = renderReelsDesignHtml(quote(), "all", assets);
    expect(html).toContain("url('/fonts/lyrics/NotoSerifJP-Bold.woff2')");
    expect(renderReelsDesignHtml(quote(), "all", { ...assets, fonts: { "NotoSerifJP-Bold": "data:font/woff2;base64,AA" } })).toContain("url('data:font/woff2;base64,AA')");
  });
  test("Quote: one span per reveal unit, the mark, the original line and the credit", () => {
    const html = renderReelsDesignHtml(quote(), "over", assets);
    for (let i = 0; i < 9; i++) expect(html).toContain(`id="rd-unit-${i}" data-unit="${i}"`);
    expect(html).toContain(">Kalau</span> <span");
    expect(html).toContain('id="rq-mark"');
    expect(html).toContain("明日この街が消えても、夕焼けだけは覚えていたい。");
    expect(html).toContain("Aoi · Kota Senja, Episode 7");
    expect(html).toContain("top:1215px");
    expect(renderReelsDesignHtml(quote({ showMark: false }), "over", assets)).not.toContain('id="rq-mark"');
    // `at` bakes the opacity of that time.
    const baked = renderReelsDesignHtml(quote({ quoteTiming: { start: 1, end: 3, words: WORDS } }), "over", assets, { at: 0, duration: 10 });
    expect(baked).toContain('data-unit="0" style="opacity:0"');
  });
  test("Compare: the highlighted headline, labels on their frames, the VS capsule, the caption", () => {
    const html = renderReelsDesignHtml(compare(), "over", assets);
    expect(html).toMatch(/Trailer 1 vs Trailer 2: <span style="background:#F1FF32;color:#111111[^"]*">apa yang berubah\?<\/span>/);
    expect(html).toContain('id="rc-label-a" style="position:absolute;left:40px;top:380px');
    expect(html).toContain('id="rc-label-b" style="position:absolute;left:40px;top:1040px');
    expect(html).toContain('id="rc-vs" style="position:absolute;left:450px;top:930px;width:180px;height:140px');
    expect(html).toContain("Palet warna lebih gelap.");
    expect(renderReelsDesignHtml(compare({ showLabels: false, showVs: false }), "over", assets)).not.toMatch(/rc-label-a|rc-vs/);
  });
  test("Facts: the card holds every fact in one grid cell with its badge, dots and source", () => {
    const html = renderReelsDesignHtml(facts(), "over", assets, { at: 0, duration: 9 });
    expect(html).toContain('id="rf-card"');
    expect(html).toContain("FAKTA #2");
    expect(html).toContain("Sumber: Sumber");
    expect(html.match(/grid-area:1\/1/g)).toHaveLength(3);
    expect(html).toContain('data-unit="1" style="grid-area:1/1;min-width:0;opacity:0"');
    expect(renderReelsDesignHtml(facts(undefined, { factLabel: "TAHUKAH" }), "over", assets)).toContain("TAHUKAH #1");
  });
  test("layers: the other stays in the layout, hidden", () => {
    expect(renderReelsDesignHtml(quote(), "under", assets)).toContain('data-part="over" style="visibility:hidden"');
    expect(renderReelsDesignHtml(quote(), "over", assets)).toContain('data-part="under" style="visibility:hidden"');
    expect(() => renderReelsDesignHtml(quote({ quoteSize: 999 }), "all", assets)).toThrow("Ukuran kutipan");
  });
});

describe("reels designs: ffmpeg graph", () => {
  const video = { duration: 6, isVideo: true, hasAudio: true };
  test("Quote: blurred copy, the clip in its frame with a rounded mask, the over layer, each word fading in, ending in [out]", () => {
    const c = quote({ quoteTiming: { start: 1, end: 3, words: WORDS } });
    const units = Array.from({ length: 9 }, (_, i) => ({ left: 100 + i * 2, top: 1300, width: 200, height: 100 }));
    expect(reelsDesignInputs(c, 9)).toEqual(["mask-a", ...Array.from({ length: 9 }, (_, i) => `unit-${i}`)]);
    const { graph, audio } = reelsDesignVideoFilter(c, { duration: 6, a: video }, units);
    expect(audio).toBe("main");
    expect(graph).toContain("[forbg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=40:2[bg]");
    expect(graph).toContain(reelsCoverCrop(900, 980, 50, 50, 1));
    expect(graph).toContain("[3:v]format=gray,scale=900:980[mask-a]");
    expect(graph).toContain("[under][clip-a]overlay=x=90:y=220:shortest=1[s0]");
    expect(graph).toContain("[4:v]format=rgba,fade=t=in:st=1:d=0.25:alpha=1[u0]");
    expect(graph).toContain("[t0][u0]overlay=x=100:y=1300:eof_action=repeat[t1]");
    expect(graph.endsWith("[t9]null[out]")).toBe(true);
    expect(reelsDesignVideoFilter(quote({ revealFade: 0, quoteTiming: { start: 1, end: 3, words: WORDS } }), { duration: 6, a: video }, units).graph).toContain("[t0][u0]overlay=x=100:y=1300:eof_action=repeat:enable='gte(t,1)'[t1]");
    expect(reelsDesignVideoFilter(quote({ blurIntensity: 0 }), { duration: 6, a: video }).graph).toContain("crop=1080:1920[bg]");
  });
  test("crop focus and zoom match CSS cover + object-position + scale about the focus", () => {
    expect(reelsCoverCrop(1080, 640, 30, 70, 1.5)).toBe("crop=w='min(iw,ih*1.687500)/1.5000':h='min(ih,iw/1.687500)/1.5000':x='(iw-ow)*0.3000':y='(ih-oh)*0.7000',scale=1080:640:flags=lanczos,setsar=1");
    expect(reelsCoverCrop(900, 980, 50, 50)).not.toContain("/1.0000");
  });
  test("Compare Bersamaan: both clips over the background colour, sound from A", () => {
    const { graph, audio } = reelsDesignVideoFilter(compare(), { duration: 6, a: video, b: { duration: 4, isVideo: true, hasAudio: true } });
    expect(audio).toBe("main");
    expect(reelsDesignInputs(compare(), 0)).toEqual(["secondary"]);
    expect(graph).toContain("[3:v]setpts=PTS-STARTPTS,setsar=1,fps=30,crop=");
    expect(graph).toContain("[under][clip-a]overlay=x=0:y=350:eof_action=repeat[pa]");
    expect(graph).toContain("[pa][clip-b]overlay=x=0:y=1010:eof_action=repeat[s0]");
    expect(graph).not.toContain("tpad");
    expect(graph).not.toContain("colorchannelmixer");
    expect(graph.endsWith("[t0]null[out]")).toBe(true);
  });
  test("Compare Bergantian: holds, darkening and the sound of A then B", () => {
    const c = compare({ playbackMode: "sequence", dimInactive: 0.5 });
    const { graph, audio } = reelsDesignVideoFilter(c, { duration: 10, a: video, b: { duration: 4, isVideo: true, hasAudio: false } });
    expect(audio).toBe("mixed");
    expect(graph).toContain("tpad=stop_mode=clone:stop_duration=10,colorchannelmixer=rr=0.5000:gg=0.5000:bb=0.5000:enable='gte(t,6)'[clip-a]");
    expect(graph).toContain("tpad=start_mode=clone:start_duration=6,colorchannelmixer=rr=0.5000:gg=0.5000:bb=0.5000:enable='lt(t,6)'[clip-b]");
    expect(graph).toContain("[0:a]atrim=0:6,asetpts=PTS-STARTPTS,aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=6[aa]");
    expect(graph).toContain("anullsrc=channel_layout=stereo:sample_rate=44100,atrim=0:4,aformat=sample_fmts=fltp:channel_layouts=stereo[ab]");
    expect(graph).toContain("[aa][ab]concat=n=2:v=0:a=1[aout]");
    // Audio chains come first: the graph still ends in [out] for subtitles.
    expect(graph.indexOf("[aout]")).toBeLessThan(graph.indexOf("[out]"));
    expect(/\[out\]$/.test(graph)).toBe(true);
    // A photo for B is looped (no tpad).
    expect(reelsDesignVideoFilter(c, { duration: 10, a: video, b: { duration: 4, isVideo: false } }).graph).not.toContain("start_mode=clone");
  });
  test("Facts: the clip on the background, the card's contents fading in and out", () => {
    const c = facts(undefined, { boxRadius: 20 });
    const units = [0, 1, 2].map(() => ({ left: 50, top: 900, width: 980, height: 560 }));
    expect(reelsDesignInputs(c, 3)).toEqual(["mask-a", "unit-0", "unit-1", "unit-2"]);
    const { graph, audio } = reelsDesignVideoFilter(c, { duration: 9, a: { duration: 9, isVideo: false } }, units);
    expect(audio).toBe("silent");
    expect(graph).toContain("color=c=black:s=1080x1920:r=30:d=9[base]");
    expect(graph).toContain("[4:v]format=rgba,fade=t=out:st=2.8:d=0.2:alpha=1[u0]");
    expect(graph).toContain("[5:v]format=rgba,fade=t=in:st=3:d=0.2:alpha=1,fade=t=out:st=5.8:d=0.2:alpha=1[u1]");
    expect(graph).toContain("[6:v]format=rgba,fade=t=in:st=6:d=0.2:alpha=1[u2]");
    expect(() => reelsDesignVideoFilter(c, { duration: 9, a: video }, units.slice(0, 4).concat(units))).toThrow();
  });
  test("the render guard runs in the graph too", () => {
    expect(() => reelsDesignVideoFilter(facts([fact("A", { seconds: 6 }), fact("B", { seconds: 6 }), fact("C", { seconds: 1 })]), { duration: 10, a: video })).toThrow("Durasi fakta");
  });
});

describe("reels designs: editor parts", () => {
  test("every part moves and sizes real fields", () => {
    for (const design of REELS_DESIGNS) {
      const keys = REELS_DESIGN_FIELDS[design.kind].map((f) => f.key);
      for (const part of reelsDesignParts(design.kind)) {
        for (const key of [part.x, part.y, part.size.key, part.aspectKey, part.edge?.key].filter(Boolean)) expect({ design: design.kind, key, known: keys.includes(key!) }).toEqual({ design: design.kind, key, known: true });
      }
    }
    expect(reelsDesignParts("compare").map((p) => p.id)).toEqual(["frameA", "frameB", "logo", "headline", "labelA", "labelB", "vs", "caption"]);
  });
  test("drags clamp to the field ranges and snap offsets to the centre line", () => {
    const [media, logo, text] = reelsDesignParts("quote");
    expect(reelsDesignDragPatch("quote", logo, { logoX: 0, logoTop: 90 }, 10, 30)).toEqual({ logoX: 0, logoTop: 120 });
    expect(reelsDesignDragPatch("quote", logo, { logoX: 0, logoTop: 90 }, 40, -500)).toEqual({ logoX: 40, logoTop: 0 });
    expect(reelsDesignDragPatch("quote", text, { textX: 110, textTop: 1215 }, 5, 10)).toEqual({ textX: 115, textTop: 1225 });
    const footer = reelsDesignParts("facts").find((p) => p.id === "footer")!;
    expect(reelsDesignDragPatch("facts", footer, { footerBottom: 70 }, 0, -20)).toEqual({ footerBottom: 90 });
    // A frame keeps its aspect on a corner resize; the bottom edge sets its height alone.
    expect(reelsDesignSizePatch("quote", media, quote(), 450)).toEqual({ boxWidth: 450, boxHeight: 490 });
    expect(reelsDesignEdgePatch("quote", media, 980, -61)).toEqual({ boxHeight: 920 });
    expect(reelsDesignSizePatch("quote", text, quote(), 1.234)).toEqual({ textScale: 1.23 });
    expect([reelsDesignPartForGroup("compare", "Media B"), reelsDesignPartForGroup("facts", "Teks fakta"), reelsDesignPartForGroup("quote", "Kutipan")]).toEqual(["frameB", "card", "text"]);
  });
});

describe("reels quote: bold colour, background colour, extra text, footer", () => {
  const assets = brandRenderAssets(MOKULTUR);

  test("**bold** marks leave the text and the reveal timing alone, and are kept per character", () => {
    const tokens = quoteTokens("Aku **pasti** kembali,\n**janji**.");
    expect(tokens.map((t) => t.text)).toEqual(["Aku", "pasti", "kembali,", "janji."]);
    expect(tokens.map((t) => t.sep)).toEqual(["", " ", " ", "\n"]);
    expect(tokens[0].bold).toBeUndefined();
    expect(tokens[1].bold).toEqual([true, true, true, true, true]);
    expect(tokens[3].bold).toEqual([true, true, true, true, true, false]);
    // Japanese runs split per character as before, with the mark carried along.
    const jp = quoteTokens("明日**この**街");
    expect(jp.map((t) => t.text)).toEqual(["明", "日", "こ", "の", "街"]);
    expect(jp.map((t) => Boolean(t.bold?.[0]))).toEqual([false, false, true, true, false]);
    // An unmatched ** stays literal; the spoken-word matching ignores the marks.
    expect(quoteTokens("5 ** 3").map((t) => t.text)).toEqual(["5", "**", "3"]);
    const timing = { start: 1, end: 3, words: [{ start: 1, end: 1.4, text: "aku" }, { start: 1.4, end: 2, text: "pasti" }, { start: 2, end: 3, text: "kembali" }] };
    expect(quoteRevealTimes(quote({ quoteText: "Aku **pasti** kembali", quoteTiming: timing, quoteOffset: 0 }))).toEqual([1, 1.4, 2]);
  });

  test("bold words are drawn in the bold colour", () => {
    const html = renderReelsDesignHtml(quote({ quoteText: "Aku **pasti** kembali", quoteBoldColor: "#FF5A5F", quoteColor: "#FAFAFA" }), "over", assets);
    expect(html).toContain('<span style="color:#FF5A5F">pasti</span>');
    expect(html).toContain("color:#FAFAFA");
    expect(html).not.toContain("**");
  });

  test("a colour background replaces the darkened blur, and the graph skips the blur", () => {
    const blurred = quote();
    expect(blurred.bgMode).toBe("blur");
    expect(renderReelsDesignHtml(blurred, "under", assets)).toContain("linear-gradient(");
    const plan = { duration: 8, a: { duration: 8, isVideo: true, hasAudio: true } };
    expect(reelsDesignVideoFilter(blurred, plan).graph).toContain("boxblur=");

    const coloured = quote({ bgMode: "color", bgColor: "#1B2A4A" });
    const under = renderReelsDesignHtml(coloured, "under", assets);
    expect(under).toContain("background:#1B2A4A");
    expect(under).not.toContain("linear-gradient(");
    expect(reelsDesignVideoFilter(coloured, plan).graph).not.toContain("boxblur=");
    // A broken colour (from an older config) falls back to the default instead of blocking the render.
    expect(resolveReelsDesign({ ...coloured, bgColor: "merah" }).bgColor).toBe("#111111");
  });

  test("the extra text sits right under the quote", () => {
    const html = renderReelsDesignHtml(quote({ quoteSubtext: "Frieren · Sumber: Crunchyroll", subtextColor: "#DDDDDD", subtextOpacity: 1 }), "over", assets);
    const quoteAt = html.indexOf('id="rq-quote"'), subAt = html.indexOf('id="rq-sub"'), originalAt = html.indexOf('id="rq-original"');
    expect(quoteAt).toBeGreaterThan(0);
    expect(subAt).toBeGreaterThan(quoteAt);
    expect(originalAt).toBeGreaterThan(subAt);
    expect(html).toContain("Frieren · Sumber: Crunchyroll");
    expect(html).toContain("rgba(221,221,221,1)");
    expect(renderReelsDesignHtml(quote(), "over", assets)).not.toContain("rq-sub");
    expect(validateReelsDesign(quote({ quoteSubtext: "x".repeat(161) }))).toContain("Teks tambahan");
    // Per-output text: never part of a template default.
    expect(pickTemplateDefaultConfig("reels-quote", quote({ quoteSubtext: "Sumber" }))).not.toHaveProperty("quoteSubtext");
  });

  test("footer at the bottom, white on the dark background by default, and it can be hidden", () => {
    const html = renderReelsDesignHtml(quote(), "over", assets);
    expect(html).toContain('id="rf-footer"');
    expect(html).toContain("bottom:70px");
    expect(html).toContain("filter:brightness(0) invert(1)");
    expect(renderReelsDesignHtml(quote({ footerTone: "dark" }), "over", assets)).toContain("filter:brightness(0)\"");
    expect(renderReelsDesignHtml(quote({ footerType: "none" }), "over", assets)).not.toContain("rf-footer");
    expect(reelsDesignParts("quote").map((part) => part.id)).toContain("footer");
    expect(reelsDesignPartForGroup("quote", "Footer")).toBe("footer");
    expect(reelsDesignPartForGroup("quote", "Teks tambahan")).toBe("text");
  });

  test("values left over from another template fall back to Quote's defaults", () => {
    // A real output switched from Classic White carries footerType "text" and an empty bgColor.
    const c = resolveReelsDesign({ layoutStyle: "reels-quote", quoteText: "Halo", footerType: "text", bgColor: "", footerHeight: 999 });
    expect([c.footerType, c.bgColor, c.footerHeight]).toEqual(["official-socials", "#111111", 40]);
    expect(validateReelsDesign(c)).toBeNull();
  });

  test("the brand highlight colours the bold words too; editor-only fields follow their switch", () => {
    expect(resolveReelsDesign({ layoutStyle: "reels-quote" }, undefined, normalizeBrand({ ...MOKULTUR, highlight: "#00C2FF" })).quoteBoldColor).toBe("#00C2FF");
    const field = (key: string) => REELS_DESIGN_FIELDS.quote.find((f) => f.key === key)!;
    expect(field("bgColor").when).toEqual({ key: "bgMode", equals: "color" });
    expect(field("blurIntensity").when).toEqual({ key: "bgMode", equals: "blur" });
    expect(field("footerHeight").when).toEqual({ key: "footerType", equals: "official-socials" });
    expect(EASY_FIELDS.quote?.some?.((f: any) => f.key === "quoteSubtext") ?? JSON.stringify(EASY_FIELDS).includes("quoteSubtext")).toBe(true);
  });
});
