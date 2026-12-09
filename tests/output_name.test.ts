/**
 * The name an output shows in the editor header and the output list (12 Nov 2026): the importer
 * names every reel "Classic White Reel", and the name stayed after the template was changed, so a
 * Reels Card was captioned "Classic White Reel".
 */
import { describe, expect, test } from "bun:test";
import { outputBaseName } from "../apps/web/src/lib/output-name";

const templates = [
  { id: "tmpl_classic_white_reels", name: "Mokultur Classic White Reels (1080x1920)" },
  { id: "tmpl_reels_card", name: "Mokultur Reels Card" },
];

describe("nama output", () => {
  test("an imported reel shows the template it uses now", () => {
    expect(outputBaseName({ type: "video", name: "Classic White Reel", templateId: "tmpl_reels_card" }, templates)).toBe("Mokultur Reels Card");
    // Still on Classic White: its short name stays.
    expect(outputBaseName({ type: "video", name: "Classic White Reel", templateId: "tmpl_classic_white_reels" }, templates)).toBe("Classic White Reel");
    // A template the workspace does not list: the stored name.
    expect(outputBaseName({ type: "video", name: "Classic White Reel", templateId: "tmpl_unknown" }, templates)).toBe("Classic White Reel");
  });

  test("a name a person or another flow gave is kept", () => {
    expect(outputBaseName({ type: "video", name: "Versi TikTok", templateId: "tmpl_reels_card" }, templates)).toBe("Versi TikTok");
    expect(outputBaseName(null, templates)).toBe("");
  });

  test("an image output's automatic name follows its template and mode", () => {
    expect(outputBaseName({ type: "carousel", name: "Gambar Tunggal: Classic White", templateId: "tmpl_stiker_berita", config: { imageMode: "single" } }, templates)).toBe("Gambar Tunggal: Stiker · Berita");
    expect(outputBaseName({ type: "carousel", name: "Gambar Tunggal: Stiker · Berita", templateId: "tmpl_stiker_berita", config: { imageMode: "carousel" } }, templates)).toBe("Carousel: Stiker · Berita");
    expect(outputBaseName({ type: "carousel", name: "Poster promo", templateId: "tmpl_stiker_berita", config: { imageMode: "single" } }, templates)).toBe("Poster promo");
  });
});
