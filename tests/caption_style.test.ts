import { describe, expect, it } from "bun:test";
import {
  describeCaptionStyle,
  formatStyleForPrompt,
  isEmptyCaptionStyle,
  normalizeCaptionStyle,
  normalizeGenerationRequest,
  sameCaptionStyle,
  CAPTION_STYLE_NOTES_MAX,
} from "../packages/caption-engine/src";

describe("caption style (Gaya, Ingat gaya ini)", () => {
  it("normalizes anything stored or sent: known tones only, two at most, a known length, trimmed notes", () => {
    expect(normalizeCaptionStyle({ tones: ["Santai", "santai", "lucu", "kritis", "hangat"], length: "sangat-panjang", notes: "  catatan \r\n baris  " }))
      .toEqual({ tones: ["santai", "kritis"], length: "", notes: "catatan \n baris" });
    expect(normalizeCaptionStyle(JSON.stringify({ tones: ["formal"], length: "singkat" }))).toEqual({ tones: ["formal"], length: "singkat", notes: "" });
    expect(normalizeCaptionStyle("not json")).toEqual({ tones: [], length: "", notes: "" });
    expect(normalizeCaptionStyle({ notes: "x".repeat(CAPTION_STYLE_NOTES_MAX + 50) }).notes).toHaveLength(CAPTION_STYLE_NOTES_MAX);
  });

  it("empty, same and the one-line summary people see", () => {
    expect(isEmptyCaptionStyle({ tones: [], length: "", notes: "  " })).toBe(true);
    expect(isEmptyCaptionStyle(null)).toBe(true);
    expect(sameCaptionStyle({ tones: ["santai", "kritis"], length: "singkat", notes: "a " }, { tones: ["kritis", "santai"], length: "singkat", notes: "a" })).toBe(true);
    expect(sameCaptionStyle({ tones: ["santai"], length: "", notes: "" }, null)).toBe(false);
    expect(describeCaptionStyle({ tones: ["santai", "kritis"], length: "singkat", notes: "x" })).toBe("Santai, Kritis · Singkat · dengan catatan");
    expect(describeCaptionStyle(null)).toBe("Gaya profil caption");
  });

  it("the prompt line names tones and length; nothing set adds nothing (old prompts stay byte for byte)", () => {
    const line = formatStyleForPrompt({ tones: ["formal"], length: "panjang", notes: "tidak di sini" });
    expect(line).toContain("Nada: formal dan rapi");
    expect(line).toContain("Panjang: panjang");
    expect(line).not.toContain("tidak di sini");
    expect(formatStyleForPrompt({ tones: [], length: "", notes: "hanya catatan" })).toBe("");
    expect(formatStyleForPrompt(null)).toBe("");
  });

  it("a generation request keeps the person's inputs; the old customNotes field becomes the notes", () => {
    expect(normalizeGenerationRequest({ context: " Konteks ", customNotes: "Catatan lama", editorialPrimary: "ya" }))
      .toEqual({ context: "Konteks", trigger: "", editorialPrimary: false, style: { tones: [], length: "", notes: "Catatan lama" } });
    expect(normalizeGenerationRequest({ style: { tones: ["santai"] }, customNotes: "Catatan" }).style).toEqual({ tones: ["santai"], length: "", notes: "Catatan" });
    expect(normalizeGenerationRequest(null).style).toEqual({ tones: [], length: "", notes: "" });
  });
});
