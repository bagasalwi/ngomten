import { describe, expect, test } from "bun:test";
import {
  CLASSIC_WHITE_FRAMING, CLASSIC_WHITE_SIZES, EASY_FALLBACK_FIELDS, EASY_FIELDS, HIGHLIGHT_DEFAULTS, IMAGE_DESIGNS, MUSIC_LYRICS_DEFAULTS, REELS_CARD_DEFAULTS,
  easyFieldsFor, easyFieldsForSlide, easyFramingCurrent, easyFramingPatch, easySlideKey, getBuiltInTemplateDefaults, resolveTemplateConfig,
  slideEditorialCopy, slideTextKeys, templateRegistry, validateClassicWhiteLayout, validateHighlight, validateMusicLyrics, validateReelsCard,
  type EasyField,
} from "../packages/template-engine/src";
import { VIDEO_OUTPUT_TEMPLATES } from "../apps/web/src/lib/output-formats";

const kindOf = (id: string) => (templateRegistry.get(id)?.type === "video" ? "video" : "carousel") as "video" | "carousel";
const textKinds = new Set(["text", "textarea"]);

describe("easy-mode field registry", () => {
  test("every template is declared or uses the headline + caption fallback", () => {
    const ids = new Set([...templateRegistry.list().map((t) => t.id), ...IMAGE_DESIGNS.map((d) => d.id), ...VIDEO_OUTPUT_TEMPLATES.map((t) => t.id)]);
    expect(ids.size).toBeGreaterThan(15);
    for (const id of ids) {
      const resolved = easyFieldsFor(id, kindOf(id));
      expect(resolved.fields.length).toBeGreaterThan(0);
      if (!resolved.declared) expect(resolved.fields).toBe(EASY_FALLBACK_FIELDS[resolved.target]);
    }
    // The templates a creator can start a content with all have their own fields.
    for (const template of VIDEO_OUTPUT_TEMPLATES) expect(easyFieldsFor(template.id, "video").declared).toBe(true);
    for (const design of IMAGE_DESIGNS.filter((d) => d.allowedModes.includes("single"))) expect(easyFieldsFor(design.id, "carousel").declared).toBe(true);
    // Unknown and legacy templates fall back, per output kind.
    expect(easyFieldsFor("tmpl_news_headline_atas", "video")).toMatchObject({ declared: false, target: "config" });
    expect(easyFieldsFor(undefined, "carousel")).toMatchObject({ declared: false, target: "slide" });
    expect(EASY_FALLBACK_FIELDS.config.map((f) => f.key)).toEqual(["headline", "subtitle"]);
    expect(EASY_FALLBACK_FIELDS.slide.map((f) => f.key)).toEqual(["headline", "summary"]);
  });

  test("the examples from the brief", () => {
    const keys = (id: string, kind: "video" | "carousel") => easyFieldsFor(id, kind).fields.map((f) => f.key);
    expect(keys("tmpl_mokultur_white_reels", "video")).toEqual(["headline", "category", "source", "mediaScale"]);
    expect(easyFieldsFor("tmpl_mokultur_white_reels", "video").fields[0].bold).toBe(true);
    expect(keys("tmpl_mokultur_highlight", "video")).toEqual(["headline", "labelLine1", "labelLine2"]);
    expect(keys("tmpl_mokultur_reels_card", "video")).toEqual(["headline", "category", "subtitle", "source"]);
    expect(keys("tmpl_mokultur_music_lyrics", "video")).toEqual(["songTitle", "songArtist", "cardTitle", "creditLine", "lyricsVisible"]);
    expect(keys("tmpl_mokultur_single_image", "carousel")).toEqual(["image", "badge", "headline", "source", "author"]);
  });

  test("declarations have 3–6 fields, unique keys and valid limits", () => {
    for (const [id, fields] of Object.entries(EASY_FIELDS)) {
      expect(fields.length, id).toBeGreaterThanOrEqual(3);
      expect(fields.length, id).toBeLessThanOrEqual(6);
      expect(new Set(fields.map((f) => f.key)).size, id).toBe(fields.length);
    }
    const all: EasyField[] = [...Object.values(EASY_FIELDS).flat(), ...EASY_FALLBACK_FIELDS.config, ...EASY_FALLBACK_FIELDS.slide];
    for (const field of all) {
      expect(field.label.trim().length, field.key).toBeGreaterThan(0);
      if (textKinds.has(field.kind)) {
        expect(Number.isInteger(field.maxLength), field.key).toBe(true);
        expect(field.maxLength!, field.key).toBeGreaterThan(0);
        expect(field.maxLength!, field.key).toBeLessThanOrEqual(600);
      } else {
        expect(field.maxLength, field.key).toBeUndefined();
      }
      if (field.kind === "framing") expect(field.presets?.length).toBeGreaterThan(1);
      if (field.toggleKey || field.kind === "toggle") expect(typeof field.toggleDefault).toBe("boolean");
    }
  });

  test("limits stay inside what the templates accept", () => {
    const longest = (id: string) => Object.fromEntries(EASY_FIELDS[id].filter((f) => textKinds.has(f.kind)).map((f) => [f.key, "x".repeat(f.maxLength!)]));
    expect(validateHighlight({ ...HIGHLIGHT_DEFAULTS, ...longest("tmpl_mokultur_highlight") })).toBeNull();
    expect(validateHighlight({ ...HIGHLIGHT_DEFAULTS, headline: "x".repeat(EASY_FIELDS.tmpl_mokultur_highlight[0].maxLength! + 1) })).not.toBeNull();
    expect(validateMusicLyrics({ ...MUSIC_LYRICS_DEFAULTS, ...longest("tmpl_mokultur_music_lyrics") }, { forRender: true })).toBeNull();
    for (const field of EASY_FIELDS.tmpl_mokultur_music_lyrics.filter((f) => textKinds.has(f.kind))) {
      expect(validateMusicLyrics({ ...MUSIC_LYRICS_DEFAULTS, [field.key]: "x".repeat(field.maxLength! + 1) }), field.key).not.toBeNull();
    }
    expect(validateReelsCard({ ...REELS_CARD_DEFAULTS, ...longest("tmpl_mokultur_reels_card"), showSubtitle: true })).toBeNull();
    // Toggles name real boolean keys of the template.
    expect(typeof REELS_CARD_DEFAULTS.showSubtitle).toBe("boolean");
    expect(typeof REELS_CARD_DEFAULTS.showSource).toBe("boolean");
    expect(typeof MUSIC_LYRICS_DEFAULTS.lyricsVisible).toBe("boolean");
  });

  test("Classic White framing presets stay inside the video size range and follow the workspace default", () => {
    const builtIn = resolveTemplateConfig("tmpl_mokultur_white_reels");
    for (const preset of CLASSIC_WHITE_FRAMING) {
      const patch = easyFramingPatch(preset, builtIn);
      expect(validateClassicWhiteLayout({ ...builtIn, ...patch })).toBeNull();
      if (preset.mediaScale !== "default") {
        expect(patch.mediaScale).toBeGreaterThanOrEqual(CLASSIC_WHITE_SIZES.media.min);
        expect(patch.mediaScale).toBeLessThanOrEqual(CLASSIC_WHITE_SIZES.media.max);
      }
      expect(easyFramingCurrent(CLASSIC_WHITE_FRAMING, { ...builtIn, ...patch }, builtIn)).toBe(preset.id);
    }
    expect(easyFramingPatch(CLASSIC_WHITE_FRAMING[0], builtIn)).toEqual({ mediaScale: Number(getBuiltInTemplateDefaults("tmpl_mokultur_white_reels").mediaScale), mediaOffsetY: 0, mediaOffsetX: 0 });
    // A workspace default (saved by its admin) is what "Penuh" means there.
    const workspace = resolveTemplateConfig("tmpl_mokultur_white_reels", { mediaScale: 1, mediaOffsetY: 40 });
    expect(easyFramingPatch(CLASSIC_WHITE_FRAMING[0], workspace)).toEqual({ mediaScale: 1, mediaOffsetY: 40, mediaOffsetX: 0 });
    expect(easyFramingCurrent(CLASSIC_WHITE_FRAMING, { mediaScale: 0.83 }, builtIn)).toBe("");
  });

  test("slide fields map onto each slide type's own keys, like the renderer reads them", () => {
    for (const slideType of [undefined, "cover", "textImage", "fullImage", "quote", "closing"]) {
      const keys = slideTextKeys(slideType);
      const copy = slideEditorialCopy(slideType, { [keys.headline]: "Judul A", [keys.summary]: "Ringkas B" });
      expect(copy.headline).toBe("Judul A");
      if (slideType !== "fullImage") expect(copy.summary).toBe("Ringkas B");
      expect(easySlideKey({ key: "headline" }, slideType)).toBe(keys.headline);
      expect(easySlideKey({ key: "badge" }, slideType)).toBe("badge");
    }
    const fields = EASY_FIELDS.tmpl_mokultur_news_poster_images;
    expect(easyFieldsForSlide(fields, "cover").map((f) => f.key)).toEqual(fields.map((f) => f.key));
    expect(easyFieldsForSlide(fields, "fullImage").map((f) => f.key)).toEqual(["image", "headline", "source"]);
    expect(easyFieldsForSlide(fields, "quote").map((f) => f.key)).toEqual(["headline", "summary"]);
  });
});
