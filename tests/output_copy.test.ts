import { describe, expect, test } from "bun:test";
import { planOutputCopy } from "../packages/content-engine/src/output-copy";
import { otherRatio } from "../packages/template-engine/src/output-frames";

const reel = (config: Record<string, any> = {}, templateId = "tmpl_mokultur_white_reels") => ({ id: "out_1", contentId: "cnt_1", type: "video", name: "Instagram Reel", status: "rendered", templateId, templateVersion: 3, config, activeRenderId: "rnd_9" });

describe("the other frame of an output", () => {
  test("Kutipan + Gambar has two frames: 9:16 offers 4:5 and back", () => {
    expect(otherRatio({ type: "video", templateId: null, config: { layoutStyle: "mokultur-kutipan-gambar-reel" } }, null, { cleanReel: true })).toBe("4:5");
    expect(otherRatio({ type: "video", templateId: null, config: { layoutStyle: "mokultur-kutipan-gambar-reel", aspectRatio: "4:5" } }, null, { cleanReel: true })).toBe("9:16");
  });
  test("Ranking List reads its format from the page's own look first", () => {
    expect(otherRatio({ type: "carousel", templateId: "x", config: { editorialStyle: { rankingFormat: "4:5" } } }, { rankingFormat: "9:16" }, { ranking: true })).toBe("4:5");
    expect(otherRatio({ type: "carousel", templateId: "x", config: {} }, null, { ranking: true })).toBe("9:16");
  });
  test("Classic White has two frames; a reel switched to another layout goes by its layout", () => {
    expect(otherRatio({ type: "video", templateId: "tmpl_mokultur_white_reels", config: {} })).toBe("4:5");
    expect(otherRatio({ type: "video", templateId: "tmpl_mokultur_white_reels", config: { layoutStyle: "mokultur-white", aspectRatio: "4:5" } })).toBe("9:16");
    expect(otherRatio({ type: "video", templateId: "tmpl_mokultur_white_reels", config: { layoutStyle: "mokultur-reels-card" } })).toBeNull();
  });
  test("a design with one frame offers none", () => {
    expect(otherRatio({ type: "video", templateId: "tmpl_mokultur_reels_card", config: { layoutStyle: "mokultur-reels-card" } })).toBeNull();
    expect(otherRatio({ type: "video", templateId: null, config: { layoutStyle: "headline-top" } })).toBeNull();
  });
});

describe("planning a copy of an output", () => {
  test("the copy keeps the design and the template, and starts unrendered", () => {
    const source = reel({ headline: "Judul", layoutStyle: "mokultur-white", nested: { a: 1 } });
    const plan = planOutputCopy(source, [], ["Instagram Reel"]);
    expect(plan.output).toMatchObject({ contentId: "cnt_1", type: "video", templateId: "tmpl_mokultur_white_reels", templateVersion: 3, status: "ready", activeRenderId: null, name: "Instagram Reel (salinan)" });
    expect(plan.output.config).toEqual(source.config);
    // A real copy: changing it leaves the original alone.
    plan.output.config.nested.a = 2;
    expect(source.config.nested.a).toBe(1);
  });
  test("a second copy gets a number", () => {
    expect(planOutputCopy(reel(), [], ["Instagram Reel", "Instagram Reel (salinan)"]).output.name).toBe("Instagram Reel (salinan 2)");
  });
  test("an output that was never ready stays a draft", () => {
    expect(planOutputCopy({ ...reel(), status: "draft" }, [], []).output.status).toBe("draft");
  });
  test("pages come along in order with their text and look", () => {
    const slides = [
      { position: 2, templateSlideType: "textImage", content: { heading: "Dua" }, styleOverrides: { logoScale: 0.9 } },
      { position: 1, templateSlideType: "cover", content: { title: "Satu" }, styleOverrides: null },
    ];
    const plan = planOutputCopy({ ...reel(), type: "carousel" }, slides, []);
    expect(plan.slides.map((slide) => [slide.position, slide.templateSlideType, slide.content, slide.styleOverrides])).toEqual([
      [1, "cover", { title: "Satu" }, null],
      [2, "textImage", { heading: "Dua" }, { logoScale: 0.9 }],
    ]);
  });
  test("Kutipan + Gambar copied to 4:5 carries the frame and is named after it", () => {
    const plan = planOutputCopy(reel({ layoutStyle: "mokultur-kutipan-gambar-reel", mediaTop: 500, mediaTop45: 600 }), [], [], { ratio: "4:5", design: { cleanReel: true } });
    expect(plan.output.config).toMatchObject({ aspectRatio: "4:5", mediaTop: 500, mediaTop45: 600 });
    expect(plan.output.name).toBe("Instagram Reel 4:5");
  });
  test("Ranking List copied to 9:16 sets the format on the page that decides it", () => {
    const plan = planOutputCopy({ ...reel({}, "tmpl_rank"), type: "carousel" }, [{ position: 1, templateSlideType: "cover", content: {}, styleOverrides: { rankingFormat: "4:5", rankingRowGap: 10 } }], [], { ratio: "9:16", design: { ranking: true } });
    expect(plan.slides[0].styleOverrides).toEqual({ rankingFormat: "9:16", rankingRowGap: 10 });
  });
  test("Classic White copied to 4:5 carries the frame", () => {
    const plan = planOutputCopy(reel({ layoutStyle: "mokultur-white", headline: "Judul" }), [], [], { ratio: "4:5" });
    expect(plan.output.config).toMatchObject({ aspectRatio: "4:5", headline: "Judul" });
    expect(plan.output.name).toBe("Instagram Reel 4:5");
  });
  test("a ratio the design cannot draw is refused", () => {
    expect(() => planOutputCopy(reel(), [], [], { ratio: "4:5", design: {} })).toThrow("satu ukuran");
  });
});
