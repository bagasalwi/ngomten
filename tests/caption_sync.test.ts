import { describe, expect, test } from "bun:test";
import { captionSyncedConfig, isReplaceableHeadline } from "../packages/content-engine/src/caption-sync";

describe("caption sync", () => {
  test("a style object in config.headline counts as no headline", () => {
    expect(isReplaceableHeadline({ color: "#000000", fontFamily: "inter" })).toBe(true);
    expect(isReplaceableHeadline(undefined)).toBe(true);
    expect(isReplaceableHeadline("  ")).toBe(true);
  });

  test("placeholders, raw tweets and the content title are replaced; written headlines are kept", () => {
    expect(isReplaceableHeadline("JUDUL BERITA UTAMA")).toBe(true);
    expect(isReplaceableHeadline("🗣 he said the word")).toBe(true);
    expect(isReplaceableHeadline("Kutipan + Gambar", "Kutipan + Gambar")).toBe(true);
    // The title follows the headline (0045): a headline a person saved is never replaced.
    expect(isReplaceableHeadline("Judul dari orang", "Judul dari orang", false)).toBe(false);
    expect(isReplaceableHeadline("Judul yang sudah ditulis", "Kutipan + Gambar")).toBe(false);
  });

  test("the synced config takes the AI headline and copyright without dropping other keys", () => {
    const next = captionSyncedConfig({ headline: { color: "#000" }, source: "lama", editorialStyle: { headline: { color: "#fff" } }, layoutStyle: "x" },
      { headline: "Judul AI", copyright: "© Studio" });
    expect(next.headline).toBe("Judul AI");
    expect(next.source).toBe("© Studio");
    expect(next.editorialStyle).toEqual({ headline: { color: "#fff" } });
    expect(next.layoutStyle).toBe("x");
  });

  test("a written headline survives and a missing copyright keeps the old source", () => {
    const next = captionSyncedConfig({ headline: "Judul editor", source: "© Lama" }, { headline: "Judul AI", copyright: null });
    expect(next).toEqual({ headline: "Judul editor", source: "© Lama" });
  });
});
