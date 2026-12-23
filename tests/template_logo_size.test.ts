import { describe, expect, test } from "bun:test";
import {
  IMAGE_DESIGNS, LAYERS_TEMPLATE_ID, getBuiltInTemplateDefaults, isReelsCoverTemplate, keepOrFollowLogoSize, normalizeBrand, normalizeLogoSize, hasLogoSize, imageDesignForTemplate, ownLogoSize, reelsCoverHtml,
  resolveTemplateConfig, setLogoSize, validateTemplateDefaultConfig, withLogoSize,
} from "../packages/template-engine/src";
import { resolveCoverConfig, validateCoverConfig } from "../packages/shared/src";
import { previewDocumentHtml } from "../apps/web/src/lib/preview-document";
import seed from "../packages/database/seeds/templates.json";

/**
 * Template → Ukuran logo: one size for the logo of every template (percent of the design's own
 * size) that new content starts with; a template with a size of its own keeps it.
 */
const bank = ((seed as any).templates as Array<{ id: string; type: string; name: string }>).filter((row) => !row.id.startsWith("tmpl_layers"));
const ids = bank.map((row) => row.id).filter(hasLogoSize);
const problem = (id: string, config: Record<string, any>) => validateTemplateDefaultConfig(resolveTemplateConfig(id, config));
const style = (config: Record<string, any>) => config.editorialStyle as Record<string, any>;

describe("the workspace's size on a template without a size of its own", () => {
  test("every bank template has one, except the designs that draw a mark of their own", () => {
    const without = bank.filter((row) => !hasLogoSize(row.id)).map((row) => imageDesignForTemplate(row.id));
    expect([...new Set(without)].sort()).toEqual(["bincang", "ranking-list"]);
    expect(ids.length).toBe(bank.length - without.length);
  });
  test("each in the key its design reads, and as valid as the design itself", () => {
    for (const id of ids) {
      const config = withLogoSize(id, {}, 0.85);
      expect([id, Number(ownLogoSize(id, config)?.toFixed(2))]).toEqual([id, 0.85]);
      expect([id, problem(id, config)]).toEqual([id, problem(id, {})]);
    }
    expect(style(withLogoSize("tmpl_cahaya_berita", {}, 0.85)).logoScale).toBe(0.85);
    expect(withLogoSize("tmpl_classic_white_reels", {}, 0.85).logoScale).toBe(0.68);
    expect(withLogoSize("tmpl_reels_card", {}, 0.85).logoWidth).toBe(187);
    expect(withLogoSize("tmpl_highlight_reels", {}, 0.5).logoHeight).toBe(32);
    expect(withLogoSize("tmpl_kutipan_reels", {}, 0.85).logoScale).toBe(0.85);
  });
  test("the smallest and largest size are valid in every template", () => {
    for (const id of ids) for (const size of [0.5, 1.5]) {
      const config = withLogoSize(id, {}, size);
      expect([id, size, problem(id, config)]).toEqual([id, size, problem(id, {})]);
      expect([id, Number(ownLogoSize(id, config)?.toFixed(1))]).toEqual([id, size]);
    }
  });
  test("the rest of the design stays: a photo template's own look is not replaced by the size alone", () => {
    for (const id of ids) {
      const { editorialStyle: before = {}, ...flat } = getBuiltInTemplateDefaults(id) as Record<string, any>;
      const merged = { ...getBuiltInTemplateDefaults(id), ...withLogoSize(id, {}, 0.85) } as Record<string, any>;
      const { logoScale: _a, ...after } = merged.editorialStyle || {};
      const { logoScale: _b, ...own } = before;
      expect([id, after]).toEqual([id, own]);
      for (const key of Object.keys(flat)) if (!["logoScale", "logoWidth", "logoHeight"].includes(key)) expect([id, key, merged[key]]).toEqual([id, key, flat[key]]);
    }
  });
  test("a saved default without a logo size keeps everything it saved", () => {
    const saved = { width: 1080, editorialStyle: { mkLayout: "berita", headline: { fontSize: 90 } } };
    expect(withLogoSize("tmpl_stiker_berita", saved, 0.85)).toEqual({ width: 1080, editorialStyle: { mkLayout: "berita", headline: { fontSize: 90 }, logoScale: 0.85 } });
    expect(saved.editorialStyle).not.toHaveProperty("logoScale");
  });
  test("100%, or no setting, changes nothing at all", () => {
    for (const id of ids) for (const size of [1, undefined, null]) expect(withLogoSize(id, {}, size as any)).toEqual({});
  });
  test("a design without a logo size is left alone", () => {
    expect(withLogoSize("tmpl_bincang_kabar", {}, 0.85)).toEqual({});
    expect(withLogoSize(LAYERS_TEMPLATE_ID, { a: 1 }, 0.85)).toEqual({ a: 1 });
    expect(withLogoSize("tmpl_tidak_ada", {}, 0.85)).toEqual({});
  });
  test("every photo template's own drawing takes it", () => {
    const brand = normalizeBrand({ primaryLogoUrl: "/logos/a.png", secondaryLogoUrl: "/logos/b.png" }, "Uji");
    const draw = (id: string, saved: Record<string, any>) => {
      const config = resolveTemplateConfig(id, saved) as Record<string, any>;
      return previewDocumentHtml({ design: imageDesignForTemplate(id), slideType: "cover", headline: "Judul", category: "Kabar", summary: "Isi", imageUrl: "", style: { ...config, ...(config.editorialStyle || {}) } } as any, brand);
    };
    const photos = ids.filter((id) => imageDesignForTemplate(id));
    expect(photos.length).toBeGreaterThan(40);
    for (const id of photos) expect([id, draw(id, withLogoSize(id, {}, 0.85)) === draw(id, {})]).toEqual([id, false]);
    expect(draw("tmpl_cahaya_berita", withLogoSize("tmpl_cahaya_berita", {}, 0.85))).toMatch(/\.logo\{height:7\.55\d*cqw\}/);
  });
});

describe("a template with a size of its own", () => {
  test("keeps it, also when it equals the design's", () => {
    const berita = { editorialStyle: { mkLayout: "berita", logoScale: 0.7 } };
    expect(ownLogoSize("tmpl_stiker_berita", berita)).toBe(0.7);
    expect(withLogoSize("tmpl_stiker_berita", berita, 0.85)).toEqual(berita);
    const card = { logoWidth: 220, logoScale: 1, headlineSize: 60 };
    expect(ownLogoSize("tmpl_reels_card", card)).toBe(1);
    expect(withLogoSize("tmpl_reels_card", card, 0.85)).toEqual(card);
    expect(ownLogoSize("tmpl_classic_white_reels", { logoScale: 0.8 })).toBe(1);
    // An old photo default kept the size beside the style, where the page still reads it.
    expect(ownLogoSize("tmpl_single_image", { logoScale: 0.7 })).toBe(0.7);
    expect(ownLogoSize("tmpl_cahaya_berita", {})).toBeNull();
  });
  test("set it, and let it follow again: the saved default returns to what it was", () => {
    for (const id of ids) {
      const own = setLogoSize(id, {}, 0.7);
      expect([id, Number(ownLogoSize(id, own)?.toFixed(2))]).toEqual([id, 0.7]);
      expect([id, setLogoSize(id, own, null)]).toEqual([id, {}]);
    }
    expect(setLogoSize("tmpl_reels_card", { logoWidth: 300, logoScale: 0.5, headlineSize: 60 }, 0.9)).toEqual({ logoWidth: 198, logoScale: 1, headlineSize: 60 });
    expect(setLogoSize("tmpl_reels_card", { logoWidth: 220, logoScale: 1, headlineSize: 60 }, null)).toEqual({ headlineSize: 60 });
    expect(setLogoSize("tmpl_single_image", { logoScale: 0.7, editorialStyle: { logoScale: 0.7, headline: { fontSize: 50 } } }, null)).toEqual({ editorialStyle: { headline: { fontSize: 50 } } });
  });
});

describe("Jadikan default from the editor", () => {
  test("content at the workspace's size keeps following it", () => {
    const saved = resolveTemplateConfig("tmpl_reels_card", { ...withLogoSize("tmpl_reels_card", {}, 0.85), headlineSize: 60 });
    const kept = keepOrFollowLogoSize("tmpl_reels_card", saved, 0.85);
    expect(ownLogoSize("tmpl_reels_card", kept)).toBeNull();
    expect(kept.headlineSize).toBe(60);
    expect(ownLogoSize("tmpl_cahaya_berita", keepOrFollowLogoSize("tmpl_cahaya_berita", { editorialStyle: { chLayout: "berita", logoScale: 0.85 } }, 0.85))).toBeNull();
  });
  test("another size becomes the template's own, 100% included", () => {
    expect(ownLogoSize("tmpl_cahaya_berita", keepOrFollowLogoSize("tmpl_cahaya_berita", { editorialStyle: { chLayout: "berita", logoScale: 0.6 } }, 0.85))).toBe(0.6);
    expect(keepOrFollowLogoSize("tmpl_cahaya_berita", { editorialStyle: { chLayout: "berita" } }, 0.85)).toEqual({ editorialStyle: { chLayout: "berita", logoScale: 1 } });
  });
  test("without a workspace size the default is saved as before", () => {
    const saved = { logoWidth: 220, logoScale: 1 };
    expect(keepOrFollowLogoSize("tmpl_reels_card", saved, 1)).toEqual(saved);
  });
});

describe("Reels cover designs", () => {
  const cover = { mode: "design" as const, templateId: "tmpl_cahaya_reels_cover", title: "Judul", logoScale: 0.85 };
  test("a cover carries the size it was made with; an older cover stays as it was", () => {
    expect(resolveCoverConfig(cover)).toMatchObject({ logoScale: 0.85 });
    expect(resolveCoverConfig({ ...cover, logoScale: undefined })).not.toHaveProperty("logoScale");
    for (const bad of [0, 9, "besar", null]) expect(validateCoverConfig({ ...cover, logoScale: bad })).toBe("Ukuran logo cover tidak valid.");
  });
  test("every cover design draws it", () => {
    for (const { id } of IMAGE_DESIGNS.filter((row) => isReelsCoverTemplate(row.id) && hasLogoSize(row.id))) {
      const input = { templateId: id, title: "Judul", logoUrl: "/logos/a.png", imageUrl: "" };
      expect([id, reelsCoverHtml({ ...input, logoScale: 0.85 }) !== reelsCoverHtml(input)]).toEqual([id, true]);
      expect(reelsCoverHtml({ ...input, logoScale: 1 })).toBe(reelsCoverHtml(input));
    }
  });
});

test("normalizeLogoSize: a stored setting that is missing or broken means 100%", () => {
  for (const bad of [undefined, null, "x", 0, -1, 9, {}, { size: "x" }]) expect(normalizeLogoSize(bad)).toBe(1);
  expect(normalizeLogoSize({ size: 0.85 })).toBe(0.85);
  expect(normalizeLogoSize(0.85)).toBe(0.85);
});
