import { describe, expect, test } from "bun:test";
import { renderImageSlideHtml, resolveEditorialStyles, stikerPageTextDefaults, stikerTextDefaults } from "../packages/template-engine/src";
import { MOKULTUR } from "./helpers/mokultur-brand";

/**
 * The logo's side in the panel is the side the design draws. The photo editor saves the whole
 * resolved style on any change, so a wrong default there also moved the logo by itself.
 */
const html = (design: string, style: Record<string, unknown>, slideType = "cover") => renderImageSlideHtml({
  design, slideType, content: { title: "Judul uji", badge: "FILM", source: "Uji", facts: "Satu" }, images: {}, style,
  brand: MOKULTUR, logoUrl: MOKULTUR.primaryLogoUrl, logoAltUrl: MOKULTUR.secondaryLogoUrl,
} as any);

describe("posisi logo di panel = posisi di gambar", () => {
  for (const design of ["classic", "spotlight", "cinema", "notes", "news-poster", "single-image", "quote-card", "tweet-card", "fact-card", "news-new"]) {
    test(design, () => {
      const side = resolveEditorialStyles({}, design).logoPosition;
      expect(html(design, { logoPosition: side })).toBe(html(design, {}));
    });
  }

  test("News New is centred until a side is picked, and an unrelated change does not move the logo", () => {
    expect(resolveEditorialStyles({}, "news-new").logoPosition).toBe("center");
    const saved = { ...resolveEditorialStyles({}, "news-new"), logoScale: 1.2 };
    expect(html("news-new", saved)).toContain("left:50%;top:3.2%");
    expect(html("news-new", { logoPosition: "left" })).toContain("left:13%;top:3.2%");
  });

  test("Stiker: every page follows the picked side, the Reels cover from the middle", () => {
    const reels = { mkLayout: "reels", mkRubrik: "berita" }, berita = { mkLayout: "berita", mkRubrik: "berita" };
    expect(stikerTextDefaults(reels, "reels").logoPosition).toBe("center");
    expect(stikerTextDefaults(berita, "berita").logoPosition).toBe("left");
    expect(stikerPageTextDefaults(berita, "berita", "product").logoPosition).toBe("left");
    for (const style of [reels, berita]) {
      const side = stikerTextDefaults(style, style.mkLayout as any).logoPosition;
      const drawn = Object.fromEntries(["left", "center", "right"].map((logoPosition) => [logoPosition, html("stiker", { ...style, logoPosition })]));
      expect(drawn[side]).toBe(html("stiker", style));
      expect(new Set(Object.values(drawn)).size).toBe(3);
    }
    // A resized logo keeps the picked side.
    expect(html("stiker", { ...reels, logoPosition: "right", logoScale: 1.2 })).toMatch(/\.logo\{width:[^}]+\}\n\.logo\{left:auto;right:7\.4074cqw;transform:none\}/);
  });
});
