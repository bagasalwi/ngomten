import { describe, expect, test } from "bun:test";
import {
  CAPTION_MODE_IDS, CAPTION_MODES, captionModeForType, captionModeOf, firstCaptionSetup, isReferenceText, panelCaptionSetup,
} from "../packages/caption-engine/src/modes";
import { normalizeGenerationRequest } from "../packages/caption-engine/src/generation";
import { EMPTY_CAPTION_STYLE, type CaptionStyle } from "../packages/caption-engine/src/style";

/**
 * Mode caption (12 Nov 2026): Bagas writes three kinds of caption (berita, informatif, "ikuti
 * referensi") and the form asked for a dozen settings each time. A mode is a preset of nada,
 * panjang, catatan and "utamakan referensi"; the first caption gets one too, since it was written
 * with no direction at all (29 of 41 were made again).
 */
const SAVED: CaptionStyle = { tones: ["santai", "jenaka"], length: "singkat", notes: "Soroti pro-kontra di komunitas." };

describe("mode caption", () => {
  test("three modes, in the order of the buttons; each is a full preset", () => {
    expect([...CAPTION_MODE_IDS]).toEqual(["berita", "informatif", "referensi"]);
    expect(CAPTION_MODES.berita.label).toBe("Berita");
    expect(CAPTION_MODES.berita.style).toMatchObject({ tones: ["informatif"], length: "singkat" });
    expect(CAPTION_MODES.berita.style.notes).toContain("poin berita");
    expect(CAPTION_MODES.berita.editorialPrimary).toBe(false);
    expect(CAPTION_MODES.informatif.style).toMatchObject({ tones: ["santai", "informatif"], length: "singkat" });
    expect(CAPTION_MODES.referensi.label).toBe("Ikuti referensi");
    // The reference decides the length; the caption keeps to it.
    expect(CAPTION_MODES.referensi.style).toMatchObject({ tones: [], length: "" });
    expect(CAPTION_MODES.referensi.editorialPrimary).toBe(true);
    for (const id of CAPTION_MODE_IDS) expect(CAPTION_MODES[id].hint.length).toBeGreaterThan(20);
  });

  test("the mode a Tipe konten starts with", () => {
    expect(captionModeForType("news")).toBe("berita");
    expect(captionModeForType("reupload")).toBe("informatif");
    expect(captionModeForType("fan")).toBe("informatif");
    expect(captionModeForType(null)).toBe("informatif");
  });

  test("which mode a style is: the preset as it is, or none once changed", () => {
    expect(captionModeOf(CAPTION_MODES.berita.style, false)).toBe("berita");
    expect(captionModeOf(CAPTION_MODES.referensi.style, true)).toBe("referensi");
    expect(captionModeOf({ ...CAPTION_MODES.berita.style, length: "sedang" }, false)).toBeNull();
    expect(captionModeOf(CAPTION_MODES.berita.style, true)).toBeNull();
    expect(captionModeOf(EMPTY_CAPTION_STYLE, false)).toBeNull();
  });

  test("first caption: a typed reference is followed; else the workspace's style; else the type's mode", () => {
    const text = "Panggung musik Jepang di Jakarta kembali menyala. ".repeat(6);
    expect(firstCaptionSetup({ reference: text, savedStyle: SAVED, contentType: "news" })).toEqual({ mode: "referensi", style: CAPTION_MODES.referensi.style, editorialPrimary: true });
    // A line or two says what the post is about; following it would forbid the facts it lacks.
    expect(firstCaptionSetup({ reference: "Avengers Endgame", savedStyle: null, contentType: "news" })).toEqual({ mode: "berita", style: CAPTION_MODES.berita.style, editorialPrimary: false });
    expect([isReferenceText("kata ".repeat(39)), isReferenceText("kata ".repeat(40)), isReferenceText(`Lihat ${"https://x.com/a ".repeat(50)}`), isReferenceText(null)]).toEqual([false, true, false, false]);
    expect(firstCaptionSetup({ reference: "", savedStyle: SAVED, contentType: "news" })).toEqual({ mode: null, style: SAVED, editorialPrimary: false });
    expect(firstCaptionSetup({ reference: "", savedStyle: null, contentType: "news" })).toEqual({ mode: "berita", style: CAPTION_MODES.berita.style, editorialPrimary: false });
    expect(firstCaptionSetup({ reference: "", savedStyle: EMPTY_CAPTION_STYLE, contentType: "reupload" }).mode).toBe("informatif");
    expect(firstCaptionSetup({ reference: "", savedStyle: null, contentType: null }).mode).toBe("informatif");
  });

  test("the panel opens with the last run's mode or style, else the workspace's style, else the type's mode", () => {
    const last = (input: Record<string, unknown>) => normalizeGenerationRequest(input);
    // The last run named a mode.
    expect(panelCaptionSetup({ last: last({ mode: "referensi" }), savedStyle: SAVED, contentType: "news" }).mode).toBe("referensi");
    // The last run had its own style (older runs, or "Opsi lain" changed).
    const custom = panelCaptionSetup({ last: last({ style: { tones: ["hangat"], length: "sedang" }, editorialPrimary: true }), savedStyle: SAVED, contentType: "news" });
    expect(custom).toEqual({ mode: null, style: { tones: ["hangat"], length: "sedang", notes: "" }, editorialPrimary: true });
    // An old first caption: no mode, empty style.
    expect(panelCaptionSetup({ last: last({ context: "x" }), savedStyle: null, contentType: "news" })).toEqual({ mode: "berita", style: CAPTION_MODES.berita.style, editorialPrimary: false });
    expect(panelCaptionSetup({ last: null, savedStyle: SAVED, contentType: "news" })).toEqual({ mode: null, style: SAVED, editorialPrimary: false });
    expect(panelCaptionSetup({ last: null, savedStyle: null, contentType: "reupload" }).mode).toBe("informatif");
  });

  test("a request keeps its mode; a mode alone brings its preset (the agent API sends only that)", () => {
    expect(normalizeGenerationRequest({ context: "x", mode: "berita" })).toMatchObject({ mode: "berita", style: CAPTION_MODES.berita.style, editorialPrimary: false });
    expect(normalizeGenerationRequest({ context: "x", mode: "referensi" })).toMatchObject({ mode: "referensi", editorialPrimary: true });
    // A style sent with the mode is the person's (Opsi lain): it is kept, the mode with it.
    const own = normalizeGenerationRequest({ mode: "berita", style: { tones: ["jenaka"], length: "panjang" }, editorialPrimary: true });
    expect(own).toMatchObject({ mode: "berita", style: { tones: ["jenaka"], length: "panjang", notes: "" }, editorialPrimary: true });
    expect("mode" in normalizeGenerationRequest({ context: "x", mode: "apa saja" })).toBe(false);
    expect("mode" in normalizeGenerationRequest({ context: "x" })).toBe(false);
  });
});
