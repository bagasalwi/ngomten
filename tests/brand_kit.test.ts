import { describe, expect, test } from "bun:test";
import {
  DEFAULT_BRAND_KIT, REELS_CARD_DEFAULTS, applyBrandKit, applyBrandKitToSlideStyle, brandKitFamilyFor, getBuiltInTemplateDefaults,
  brandKitFromWorkspace, normalizeBrandKit, renderEditorialHtml, renderReelsCardHtml, renderSingleImageHtml, resolveEditorialStyles,
  revertBrandKit, validateBrandKit, validateBrandKitName, validateEditorialStyleOverrides, validateReelsCard, validateTemplateDefaultConfig,
  type BrandKit,
} from "../packages/template-engine/src";
import { mokulturImageInput, mokulturUrlAssets } from "./helpers/mokultur-brand";

const kit: BrandKit = {
  accent: "#FF5500", ink: "#101820", background: "#FAF4E3", mutedText: "#5A5A5A",
  categoryBackground: "#0055FF", categoryText: "#FFFFFF", categoryRadius: 12,
  headlineFont: "georgia", bodyFont: "arial",
  logo: { variant: "ngobrolin", scale: 1.2, position: "right" },
  footer: { type: "text", text: "@ngobrolinkultur", scale: 0.8, align: "left" },
};
const content = { headline: "Judul **penting**", category: "Anime, Film", subtitle: "Ringkasan", source: "© Studio", mediaAssetId: "ast_1", secondaryImage: "ast_2", cropX: 30, cropY: 70 };

describe("brand kit validation", () => {
  test("accepts the Mokultur kit and a full custom kit", () => {
    expect(validateBrandKit(DEFAULT_BRAND_KIT)).toBeNull();
    expect(validateBrandKit(kit)).toBeNull();
    expect(validateBrandKit({ ...kit, logo: { variant: "custom", customUrl: "/api/storage/branding/logo_1.png" }, footer: { type: "custom", customUrl: "/api/storage/branding/footer_1.png" } })).toBeNull();
  });

  test("rejects bad colours, fonts, ranges, logo and footer settings", () => {
    expect(validateBrandKit(null)).toBeTruthy();
    expect(validateBrandKit({ ...kit, ink: "red" })).toContain("Warna judul");
    expect(validateBrandKit({ ...kit, accent: "#FFF" })).toContain("Warna aksen");
    expect(validateBrandKit({ ...kit, headlineFont: "comic-sans" })).toContain("Font judul");
    expect(validateBrandKit({ ...kit, bodyFont: undefined })).toContain("Font teks");
    expect(validateBrandKit({ ...kit, categoryRadius: 51 })).toContain("Sudut kategori");
    expect(validateBrandKit({ ...kit, categoryRadius: "4" })).toContain("Sudut kategori");
    expect(validateBrandKit({ ...kit, logo: { variant: "none" } })).toContain("logo");
    expect(validateBrandKit({ ...kit, logo: { variant: "custom" } })).toContain("Unggah logo");
    expect(validateBrandKit({ ...kit, logo: { variant: "custom", customUrl: "https://evil.example/logo.png" } })).toContain("diunggah");
    expect(validateBrandKit({ ...kit, logo: { variant: "custom", customUrl: "/api/storage/branding/../secret" } })).toContain("diunggah");
    expect(validateBrandKit({ ...kit, logo: { variant: "dual", scale: 3 } })).toContain("Ukuran logo");
    expect(validateBrandKit({ ...kit, logo: { variant: "dual", position: "top" } })).toContain("Posisi logo");
    expect(validateBrandKit({ ...kit, footer: { type: "banner" } })).toContain("Jenis footer");
    expect(validateBrandKit({ ...kit, footer: { type: "text", text: "x".repeat(61) } })).toContain("Teks footer");
    expect(validateBrandKit({ ...kit, footer: { type: "custom" } })).toContain("Unggah gambar footer");
    expect(validateBrandKit({ ...kit, footer: { type: "text", align: "justify" } })).toContain("Posisi footer");
    expect(validateBrandKit({ ...kit, footer: { type: "text", scale: 0.1 } })).toContain("Ukuran footer");
  });

  test("validates names and normalizes hex case and optional fields", () => {
    expect(validateBrandKitName("  ")).toBeTruthy();
    expect(validateBrandKitName("x".repeat(81))).toBeTruthy();
    expect(validateBrandKitName("Ngobrolin Kultur")).toBeNull();
    const normalized = normalizeBrandKit({ ...kit, accent: "#ff5500", logo: { variant: "dual", customUrl: "" }, extra: true } as any);
    expect(normalized.accent).toBe("#FF5500");
    expect(normalized.logo).toEqual({ variant: "dual" });
    expect((normalized as any).extra).toBeUndefined();
  });

  test("creates a kit from the workspace brand over the Reels Card defaults, including saved defaults", () => {
    const fromDefaults = brandKitFromWorkspace();
    expect(validateBrandKit(fromDefaults)).toBeNull();
    expect(fromDefaults).toMatchObject({ categoryBackground: REELS_CARD_DEFAULTS.categoryBg.toUpperCase(), ink: "#000000", background: "#FFFFFF", headlineFont: "inter", logo: { variant: "dual" }, footer: { type: "official-socials" } });
    const fromSaved = brandKitFromWorkspace(undefined, { categoryBg: "#ff0000", headlineFont: "Georgia", logoType: "none", footerType: "custom" });
    expect(fromSaved.categoryBackground).toBe("#FF0000");
    expect(fromSaved.headlineFont).toBe("georgia");
    expect(fromSaved.logo.variant).toBe("dual");
    expect(fromSaved.footer.type).toBe("official-socials");
  });
});

describe("applyBrandKit", () => {
  test("reels card: maps colours, fonts, badge radius, logo and footer; keeps content and stays valid", () => {
    const before = { ...REELS_CARD_DEFAULTS, ...content };
    const next = applyBrandKit("reels-card", before, kit);
    expect(next).toMatchObject({
      headlineColor: "#101820", subtitleColor: "#5A5A5A", sourceColor: "#5A5A5A", footerColor: "#5A5A5A",
      cardBg: "#FAF4E3", cardBorderColor: "#FF5500", categoryBg: "#0055FF", categoryColor: "#FFFFFF", badgeRadius: 12,
      headlineFont: "Georgia", subtitleFont: "Arial", sourceFont: "Arial", badgeFont: "Arial", footerFont: "Arial",
      logoType: "ngobrolin", logoScale: 1.2, logoPosition: "right",
      footerType: "text", watermark: "@ngobrolinkultur", watermarkScale: 0.8, footerAlign: "left",
    });
    for (const [key, value] of Object.entries(content)) expect(next[key]).toEqual(value);
    // Layout, timing and media are untouched.
    for (const key of ["cardWidth", "cardBottom", "cardPadding", "headlineSize", "mediaFit", "cardStartSeconds", "cardDurationSeconds", "layoutStyle"]) expect(next[key]).toEqual(before[key]);
    expect(validateReelsCard(next)).toBeNull();
    expect(renderReelsCardHtml(next)).toContain("@ngobrolinkultur");
    expect(before.headlineColor).toBe(REELS_CARD_DEFAULTS.headlineColor);
  });

  test("reels card: fonts the card cannot draw and optional logo/footer settings leave the template value", () => {
    const before = { ...REELS_CARD_DEFAULTS, ...content };
    const next = applyBrandKit("reels-card", before, { ...kit, headlineFont: "lilita-one", bodyFont: "nunito-sans", logo: { variant: "custom", customUrl: "/api/storage/branding/logo_x.png" }, footer: { type: "official-socials" } });
    expect(next.headlineFont).toBe(before.headlineFont);
    expect(next.subtitleFont).toBe(before.subtitleFont);
    expect(next.logoType).toBe("custom");
    expect(next.customLogoUrl).toBe("/api/storage/branding/logo_x.png");
    expect(next.logoScale).toBe(before.logoScale);
    expect(next.logoPosition).toBe(before.logoPosition);
    expect(next.watermark).toBe(before.watermark);
    expect(next.footerAlign).toBe(before.footerAlign);
    expect(validateReelsCard(next)).toBeNull();
  });

  test("classic white and older video layouts: flat colour, logo and footer keys only", () => {
    const before = { ...getBuiltInTemplateDefaults("mokultur-white"), ...content, headlineSize: 64, mediaScale: 1.5, cardBg: "#0F172A" };
    const next = applyBrandKit("video", before, kit);
    expect(next).toMatchObject({ headlineColor: "#101820", subtitleColor: "#5A5A5A", categoryBg: "#0055FF", categoryColor: "#FFFFFF", logoType: "ngobrolin", logoScale: 1.2, logoPosition: "right", footerType: "text", watermark: "@ngobrolinkultur", watermarkScale: 0.8 });
    // Classic White has no card, no font choice and no badge radius.
    expect(next.cardBg).toBe("#0F172A");
    for (const key of ["headlineFont", "badgeRadius", "editorialStyle", "footerAlign", "cardBorderColor"]) expect(next[key]).toBeUndefined();
    for (const [key, value] of Object.entries(content)) expect(next[key]).toEqual(value);
    expect(next.headlineSize).toBe(64);
    expect(next.mediaScale).toBe(1.5);
    expect(validateTemplateDefaultConfig(next)).toBeNull();
    const split = applyBrandKit("video", { ...getBuiltInTemplateDefaults("split-editorial"), ...content }, kit);
    expect(split.cardBg).toBe("#FAF4E3");
  });

  test("pop-culture reels: the look goes into editorialStyle; no footer on these designs", () => {
    const before = { layoutStyle: "pop-culture-spotlight", ...content, editorialStyle: { headline: { fontSize: 70, fontWeight: 800 } }, headlineColor: "#faf4e3" };
    const next = applyBrandKit("video", before, kit);
    expect(next.editorialStyle.headline).toMatchObject({ fontSize: 70, fontWeight: 800, color: "#101820", fontFamily: "georgia", emphasisColor: "#FF5500" });
    expect(next.editorialStyle.category).toMatchObject({ backgroundColor: "#0055FF", color: "#FFFFFF", backgroundRadius: 12, fontFamily: "arial" });
    expect(next.editorialStyle.backgroundColor).toBe("#FAF4E3");
    expect(next.editorialStyle.footerType).toBeUndefined();
    expect(next.editorialStyle.logoVariant).toBeUndefined();
    expect(next.headlineColor).toBe("#faf4e3");
    for (const [key, value] of Object.entries(content)) expect(next[key]).toEqual(value);
    expect(validateEditorialStyleOverrides(next.editorialStyle)).toBeNull();
    const html = renderEditorialHtml({ design: "pop-culture-spotlight", headline: "Judul", category: "Anime", style: { ...next, ...next.editorialStyle } });
    expect(html).toContain("#101820");
  });

  test("editorial carousel: text parts, background, logo and footer; content keys are never added", () => {
    const style = { headline: { fontSize: 64, autoFit: true }, category: { fontSize: 30, backgroundEnabled: false }, photoHeight: 60, mediaFit: "contain" };
    const next = applyBrandKit("editorial", style, kit, { design: "classic" });
    expect(next.headline).toEqual({ fontSize: 64, autoFit: true, color: "#101820", fontFamily: "georgia", emphasisColor: "#FF5500" });
    expect(next.category).toEqual({ fontSize: 30, backgroundEnabled: false, color: "#FFFFFF", backgroundColor: "#0055FF", backgroundRadius: 12, fontFamily: "arial" });
    expect(next.summary).toEqual({ color: "#5A5A5A", fontFamily: "arial" });
    expect(next.source).toEqual({ color: "#5A5A5A", fontFamily: "arial" });
    expect(next.byline).toBeUndefined();
    expect(next).toMatchObject({ backgroundColor: "#FAF4E3", logoScale: 1.2, logoPosition: "right", footerType: "text", footerText: "@ngobrolinkultur", footerScale: 0.8, footerAlign: "left", photoHeight: 60, mediaFit: "contain" });
    expect(next.logoVariant).toBeUndefined();
    for (const key of ["headline", "category", "source", "summary", "title", "badge", "image", "author"]) expect(typeof next[key] === "string").toBe(false);
    expect(validateEditorialStyleOverrides(next)).toBeNull();
    const resolved = resolveEditorialStyles(next, "classic");
    expect(resolved.headline.color).toBe("#101820");
    expect(resolved.category.backgroundEnabled).toBe(false);
    // Spotlight draws no footer, so footer keys stay out.
    expect(applyBrandKit("editorial", {}, kit, { design: "spotlight" }).footerType).toBeUndefined();
  });

  test("editorial: highlight box takes the accent when it is on", () => {
    const next = applyBrandKit("editorial", { headline: { emphasisBackgroundEnabled: true, emphasisColor: "#000000" } }, kit, { design: "news-poster" });
    expect(next.headline).toMatchObject({ emphasisBackgroundColor: "#FF5500", emphasisColor: "#000000" });
  });

  test("single image: byline, logo variant and footer are mapped and render", () => {
    const defaults = getBuiltInTemplateDefaults("mokultur-single-image").editorialStyle as Record<string, any>;
    const next = applyBrandKit("editorial", defaults, kit, { design: "single-image" });
    expect(next.byline).toMatchObject({ fontSize: 26, color: "#5A5A5A", fontFamily: "arial" });
    expect(next.logoVariant).toBe("ngobrolin");
    expect(next.headline.fontSize).toBe(64);
    expect(next.photoHeight).toBe(defaults.photoHeight);
    const html = renderSingleImageHtml({ design: "single-image", headline: "Judul", category: "Anime", author: "Bagas", style: next, ...mokulturImageInput() });
    expect(html).toContain("logo-ngobrolin");
    expect(html).toContain("@ngobrolinkultur");
    expect(applyBrandKit("editorial", defaults, { ...kit, logo: { variant: "custom", customUrl: "/api/storage/branding/a.png" } }, { design: "single-image" }).logoVariant).toBe("mokultur");
  });

  test("easy image: slide overrides inherit the output's part styles before the kit is applied", () => {
    const outputStyle = { headline: { fontSize: 58, fontWeight: 800 }, category: { fontSize: 22 } };
    const slideStyle = { footerType: "none", category: { textAlign: "right" }, variantId: "classic" };
    const next = applyBrandKitToSlideStyle(outputStyle, slideStyle, kit, "fact-card");
    expect(next.headline).toMatchObject({ fontSize: 58, fontWeight: 800, color: "#101820" });
    expect(next.category).toMatchObject({ fontSize: 22, textAlign: "right", backgroundColor: "#0055FF" });
    expect(next.variantId).toBe("classic");
    expect(next.footerType).toBe("text");
    expect(applyBrandKit("easy-image", slideStyle, kit, { design: "fact-card" })).toEqual(applyBrandKit("editorial", slideStyle, kit, { design: "fact-card" }));
    const nested = applyBrandKitToSlideStyle({}, { editorialStyle: { headline: { color: "#000000" } } }, kit, "classic");
    expect(nested.editorialStyle.headline.color).toBe("#101820");
  });

  test("does not mutate the input and handles empty configs", () => {
    const before = { ...REELS_CARD_DEFAULTS, ...content };
    const snapshot = structuredClone(before);
    applyBrandKit("reels-card", before, kit);
    const style = { headline: { color: "#000000" } };
    applyBrandKit("editorial", style, kit);
    expect(before).toEqual(snapshot);
    expect(style).toEqual({ headline: { color: "#000000" } });
    expect(applyBrandKit("editorial", undefined, kit).backgroundColor).toBe("#FAF4E3");
  });

  test("family detection", () => {
    expect(brandKitFamilyFor({ type: "video", templateId: "tmpl_mokultur_reels_card" })).toBe("reels-card");
    expect(brandKitFamilyFor({ type: "video", config: { layoutStyle: "mokultur-reels-card" } })).toBe("reels-card");
    expect(brandKitFamilyFor({ type: "video", config: { layoutStyle: "mokultur-white" } })).toBe("video");
    expect(brandKitFamilyFor({ type: "carousel", config: { editorMode: "easy" } })).toBe("easy-image");
    expect(brandKitFamilyFor({ type: "carousel", config: {} })).toBe("editorial");
    expect(brandKitFamilyFor({ type: "text" })).toBeNull();
  });
});

describe("revertBrandKit (undo once)", () => {
  test("restores what the kit changed and keeps later edits", () => {
    const before = { ...REELS_CARD_DEFAULTS, ...content };
    const after = applyBrandKit("reels-card", before, kit);
    const edited = { ...after, headline: "Judul baru", categoryBg: "#123456" };
    const reverted = revertBrandKit(edited, before, after);
    expect(reverted.headline).toBe("Judul baru");
    expect(reverted.categoryBg).toBe("#123456");
    expect(reverted.headlineColor).toBe(before.headlineColor);
    expect(reverted.logoType).toBe(before.logoType);
    expect(reverted.watermark).toBe(before.watermark);
    expect(revertBrandKit(after, before, after)).toEqual(before);
  });

  test("removes keys the kit added and reverts nested editorial parts", () => {
    const before = { headline: { fontSize: 64 } };
    const after = applyBrandKit("editorial", before, kit, { design: "classic" });
    const edited = { ...after, headline: { ...after.headline, fontSize: 80 } };
    const reverted = revertBrandKit(edited, before, after);
    expect(reverted.headline).toEqual({ fontSize: 80 });
    expect(reverted.category).toBeUndefined();
    expect(reverted.backgroundColor).toBeUndefined();
  });
});

test("default brand kit: style is applied to new outputs; Music Lyrics and content stay untouched", async () => {
  const { applyBrandKit, brandKitFamilyFor, normalizeBrandKit, DEFAULT_BRAND_KIT } = await import("../packages/template-engine/src/brand-kit");
  const kit = normalizeBrandKit({ ...DEFAULT_BRAND_KIT, ink: "#112233", accent: "#FF0066" });
  const reel = { type: "video", templateId: "tmpl_mokultur_white_reels", config: { layoutStyle: "mokultur-white", headline: "Judul asli", headlineColor: "#000000" } };
  const family = brandKitFamilyFor(reel)!;
  const dressed = applyBrandKit(family, reel.config, kit);
  expect(dressed.headline).toBe("Judul asli");
  expect(dressed.headlineColor).toBe("#112233");
});
