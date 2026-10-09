import { describe, expect, it } from "bun:test";
import { capitalizeWords } from "../apps/web/src/lib/text";

describe("capitalizeWords (Besarkan huruf awal setiap kata di judul)", () => {
  it("capitalizes every word", () => {
    expect(capitalizeWords("genap 12 tahun berlalu, melodi kaori miyazono masih menolak padam"))
      .toBe("Genap 12 Tahun Berlalu, Melodi Kaori Miyazono Masih Menolak Padam");
  });

  it("keeps acronyms, bold markers and line breaks", () => {
    expect(capitalizeWords("momen puncak TYBW: **ichigo & aizen**\ndari MAPPA"))
      .toBe("Momen Puncak TYBW: **Ichigo & Aizen**\nDari MAPPA");
  });

  it("handles hyphens, slashes, brackets and quotes", () => {
    expect(capitalizeWords("akira & estetika neo-tokyo (film/anime) \"klasik\""))
      .toBe("Akira & Estetika Neo-Tokyo (Film/Anime) \"Klasik\"");
  });

  it("leaves already capitalized text and empty input unchanged", () => {
    expect(capitalizeWords("Your Lie In April")).toBe("Your Lie In April");
    expect(capitalizeWords("")).toBe("");
  });
});
