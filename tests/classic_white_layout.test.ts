import { describe, expect, test } from "bun:test";
import baseline from "./fixtures/classic_white_overlay_baseline.json";
import { classicWhiteFilter, generateNewsOverlayHtml, newsOverlayOptions, resolveNewsRender } from "../apps/video-renderer/src/news-overlay";
import {
  CLASSIC_WHITE_LAYOUT_KEYS, CLASSIC_WHITE_SIZES, TEMPLATE_DEFAULT_KEYS, classicWhiteCopyTop, classicWhiteMediaBox, classicWhiteMediaPatch,
  pickTemplateDefaultConfig, resolveTemplateConfig, validateClassicWhiteLayout, validateTemplateDefaultConfig,
} from "../packages/template-engine/src";
import { MOKULTUR, mokulturFileAssets } from "./helpers/mokultur-brand";
import { withLegacyGoogleFonts } from "./helpers/legacy-google-fonts";

// Mokultur's workspace brand (migration 0017): the overlay embeds its logos as the worker does.
const MOKULTUR_FILES = await mokulturFileAssets();

// Same matrix the baseline was recorded with (see tests/fixtures/classic_white_overlay_baseline.json).
const BASE = {
  headline: "Momen puncak TYBW: **Ichigo & Aizen** <script>",
  category: "Know Your Culture, Anime",
  source: "© Tite Kubo / Shueisha / Pierrot \"TV\"",
  subtitle: "Rangkuman singkat yang hanya tampil bila diaktifkan.",
};
const CASES: Record<string, Record<string, unknown>> = {
  "classic-template-defaults": { __defaults: "mokultur-white" },
  "classic-editor-saved": {
    layoutStyle: "mokultur-white", aspectRatio: "9:16", categoryBg: "#F1FF32", categoryColor: "#000000", headlineBg: "transparent",
    headlineColor: "#000000", headlineSize: 70, headlineLineHeight: 1.2, headlineLetterSpacing: -3, subtitleColor: "#475569",
    watermark: "@mokultur", mediaFit: "contain", mediaScale: 1, mediaOffsetY: -40, logoScale: 1.2, badgeScale: 1.3, watermarkScale: 0.8,
    blurIntensity: 0, logoType: "dual", logoPosition: "center", taglineCopy: "", showSubtitle: false, footerType: "official-socials",
  },
  "classic-subtitle": { layoutStyle: "mokultur-white", showSubtitle: true, mediaScale: 1.5, headlineSize: 64 },
  "classic-logo-left-text-footer": { layoutStyle: "mokultur-white", logoType: "mokultur", logoPosition: "left", footerType: "text", watermark: "@mokultur", watermarkScale: 1.4, mediaScale: 0.65 },
  "classic-logo-right-custom": { layoutStyle: "mokultur-white", logoType: "custom", logoPosition: "right", footerType: "custom", __customLogo: true, mediaScale: 1.05, mediaOffsetY: 5 },
  "classic-none": { layoutStyle: "mokultur-white", logoType: "none", footerType: "none", mediaScale: 0.6, mediaOffsetY: 250, badgeScale: 0.35 },
  "classic-logo-single-ngobrolin": { layoutStyle: "mokultur-white", logoType: "ngobrolin", footerType: "logo-single", category: "A/B/C, D" },
  "classic-sparse-legacy": { layoutStyle: "mokultur-white" },
  "headline-top": { layoutStyle: "headline-top", showSubtitle: true },
  "split": { layoutStyle: "split", cardOffsetY: 40, footerType: "official-socials" },
  "breaking-bottom": { layoutStyle: "breaking-bottom", taglineCopy: "LIVE" },
  "cinematic": { layoutStyle: "cinematic", footerType: "logo-single" },
};
const ZEROS = { ...Object.fromEntries(CLASSIC_WHITE_LAYOUT_KEYS.map((key) => [key, 0])), sourceScale: 1 };

// Fonts are self-hosted since the baseline; map their link back to the recorded Google one.
const normalize = (html: string) => withLegacyGoogleFonts(html).replace(/data:image\/[a-z+]+;base64,[A-Za-z0-9+/=]+/g, "data:IMAGE");
const sha256 = (text: string) => new Bun.CryptoHasher("sha256").update(text).digest("hex");
function overlay(raw: Record<string, unknown>) {
  const { __defaults, __customLogo, ...rest } = raw as any;
  const config: Record<string, any> = { ...(__defaults ? resolveTemplateConfig(__defaults, undefined, undefined, MOKULTUR) : {}), ...BASE, ...rest };
  const render = resolveNewsRender(config, undefined, "tmpl_mokultur_white_reels", MOKULTUR);
  const html = generateNewsOverlayHtml(newsOverlayOptions(render, __customLogo ? "data:image/png;base64,QUJD" : "", __customLogo ? "data:image/png;base64,REVG" : "", MOKULTUR_FILES));
  return { render, html: normalize(html) };
}

describe("Classic White: configs without the new keys render exactly as before", () => {
  for (const [name, raw] of Object.entries(CASES)) {
    const expected = (baseline.cases as Record<string, any>)[name];
    test(name, () => {
      for (const variant of [raw, name.startsWith("classic") ? { ...raw, ...ZEROS } : raw]) {
        const { render, html } = overlay(variant);
        expect(html.length).toBe(expected.htmlLength);
        expect(sha256(html)).toBe(expected.htmlSha256);
        if (expected.filterVideo) {
          expect(classicWhiteFilter(render)).toBe(expected.filterVideo);
          expect(classicWhiteFilter(render, 5)).toBe(expected.filterPhoto);
        }
      }
    });
  }
  test("other layouts ignore Classic White offsets", () => {
    for (const name of ["headline-top", "split", "breaking-bottom", "cinematic"]) {
      const moved = overlay({ ...CASES[name], headlineOffsetX: 30, logoOffsetY: 40, sourceScale: 2, mediaOffsetX: 20 });
      expect(sha256(moved.html)).toBe((baseline.cases as Record<string, any>)[name].htmlSha256);
    }
  });
});

describe("Classic White: moved and resized elements", () => {
  const moved = {
    ...CASES["classic-editor-saved"], logoOffsetX: -120, logoOffsetY: 30, badgeOffsetX: 10, badgeOffsetY: -20, headlineOffsetX: 40, headlineOffsetY: -360,
    sourceOffsetX: -8, sourceOffsetY: 12, footerOffsetX: 6, footerOffsetY: -40, mediaOffsetX: 20, sourceScale: 1.5, headlineSize: 80, logoScale: 1.4,
  };
  test("each element gets its own translate, the source line scales, the frame moves", () => {
    const { render, html } = overlay(moved);
    expect(html).toContain("top: 70px; left: 0; right: 0; transform: translate(-120px, 30px);");
    expect(html).toContain("flex-wrap: wrap; transform: translate(10px, -20px);");
    expect(html).toContain("max-width: 980px; transform: translate(40px, -360px);");
    expect(html).toContain("font-size: 80px;");
    expect(html).toContain("font-size: 24px; font-weight: 800; color: #111827; text-transform: uppercase; letter-spacing: 1.2px;");
    expect(html).toContain("margin-top: 2px; transform: translate(-8px, 12px);");
    expect(html).toContain("bottom: 50px; left: 0; right: 0; transform: translate(6px, -40px);");
    expect(html).toContain(`height: ${Math.round(48 * 1.4)}px`);
    // Frame (mask) and ffmpeg overlay move together: centred 36 px + 20 px.
    expect(html).toContain("left: 56px; top: 320px; width: 1008px; height: 570px;");
    expect(classicWhiteFilter(render)).toContain("[whitebg][scaled]overlay=(W-w)/2+(20):320[comp]");
    expect(classicWhiteMediaBox(moved)).toEqual({ left: 56, top: 320, width: 1008, height: 570 });
  });
  test("the subtitle moves with the headline", () => {
    const { html } = overlay({ ...moved, showSubtitle: true });
    expect(html).toContain("max-width: 960px; transform: translate(40px, -360px);");
  });
  test("the video never leaves the canvas sideways", () => {
    expect(classicWhiteMediaBox({ mediaScale: 1.5, mediaOffsetX: 400 }).left).toBe(30);
    expect(classicWhiteMediaBox({ mediaScale: 1.5, mediaOffsetX: -400 }).left).toBe(0);
    expect(classicWhiteFilter(resolveNewsRender({ layoutStyle: "mokultur-white", mediaScale: 1.5, mediaOffsetX: -400 }))).toContain("overlay=(W-w)/2+(-15):360");
  });
  test("media box matches the renderer's geometry for every scale", () => {
    for (let scale = 0.35; scale <= 2; scale += 0.05) {
      for (const offsetY of [-120, 0, 37]) {
        const render = resolveNewsRender({ layoutStyle: "mokultur-white", mediaScale: scale, mediaOffsetY: offsetY });
        const box = classicWhiteMediaBox({ mediaScale: scale, mediaOffsetY: offsetY });
        expect([box.width, box.height, box.top]).toEqual([render.targetW, render.targetH, render.videoTop]);
      }
    }
  });
});

describe("Classic White: canvas edits of the video keep the copy block in place", () => {
  const config = { mediaScale: 1.5, mediaOffsetY: 0, headlineOffsetY: 10 };
  test("moving the video down shifts the copy offsets up by the same amount", () => {
    const patch = classicWhiteMediaPatch(config, { mediaOffsetY: 100, mediaOffsetX: 4 });
    expect(patch).toEqual({ mediaOffsetY: 100, mediaOffsetX: 4, badgeOffsetY: -100, headlineOffsetY: -90, sourceOffsetY: -100 });
    expect(classicWhiteCopyTop({ ...config, ...patch }) + patch.headlineOffsetY).toBe(classicWhiteCopyTop(config) + 10);
  });
  test("shrinking the video does not pull the copy up", () => {
    const patch = classicWhiteMediaPatch(config, { mediaScale: 1 });
    expect(patch.badgeOffsetY).toBe(650 - 570);
  });
  test("sideways moves leave the copy alone", () => {
    expect(classicWhiteMediaPatch(config, { mediaOffsetX: -20 })).toEqual({ mediaOffsetX: -20 });
  });
});

describe("Classic White: validation and template defaults", () => {
  test("new keys are optional and range checked", () => {
    expect(validateClassicWhiteLayout({ layoutStyle: "mokultur-white" })).toBeNull();
    expect(validateClassicWhiteLayout({ headlineOffsetX: 1080, headlineOffsetY: -1920, sourceScale: 2.5 })).toBeNull();
    expect(validateClassicWhiteLayout({ headlineOffsetX: 1081 })).toContain("headlineOffsetX");
    expect(validateClassicWhiteLayout({ footerOffsetY: -2000 })).toContain("footerOffsetY");
    expect(validateClassicWhiteLayout({ logoOffsetY: "12" })).toContain("logoOffsetY");
    expect(validateClassicWhiteLayout({ sourceScale: 3 })).toContain("sourceScale");
    expect(validateTemplateDefaultConfig({ layoutStyle: "mokultur-white", badgeOffsetY: 5000 })).toContain("badgeOffsetY");
  });
  test("positions and the source size can be a template default, the video's sideways shift cannot", () => {
    const keys = TEMPLATE_DEFAULT_KEYS as readonly string[];
    for (const key of CLASSIC_WHITE_LAYOUT_KEYS.filter((key) => key !== "mediaOffsetX")) expect(keys).toContain(key);
    expect(keys).not.toContain("mediaOffsetX");
    expect(pickTemplateDefaultConfig({ headline: "x", headlineOffsetY: -40, mediaOffsetX: 20, sourceScale: 1.2 })).toEqual({ headlineOffsetY: -40, sourceScale: 1.2 });
  });
  test("resize ranges are the inspector's slider ranges", () => {
    expect(CLASSIC_WHITE_SIZES.headline).toMatchObject({ key: "headlineSize", min: 36, max: 90, step: 2 });
    expect(CLASSIC_WHITE_SIZES.logo).toMatchObject({ key: "logoScale", min: 0.4, max: 1.6 });
    expect(CLASSIC_WHITE_SIZES.badge).toMatchObject({ key: "badgeScale", min: 0.35, max: 1.5 });
    expect(CLASSIC_WHITE_SIZES.footer).toMatchObject({ key: "watermarkScale", min: 0.4, max: 1.8 });
    expect(CLASSIC_WHITE_SIZES.source).toMatchObject({ key: "sourceScale", min: 0.5, max: 2.5 });
    // Above 650/570 the legacy frame is capped at 1050 × 650, so larger scales look the same.
    expect(classicWhiteMediaBox({ mediaScale: CLASSIC_WHITE_SIZES.media.max })).toEqual(classicWhiteMediaBox({ mediaScale: 1.5 }));
  });
});
