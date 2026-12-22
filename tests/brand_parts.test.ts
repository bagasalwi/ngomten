import { expect, test } from "bun:test";
import { designPart, footerIsText, isBrandField, photoLogo, photoLogoChoice, photoLogoPatch } from "../apps/web/src/lib/brand-parts";
import { MUSIC_SIZES, REELS_CARD_SIZES } from "../apps/web/src/lib/card-reels-edit";
import { displaySize } from "../apps/web/src/lib/element-edit";
import { HIGHLIGHT_FIELDS, MUSIC_LYRICS_FIELDS, REELS_CARD_FIELDS } from "../packages/template-engine/src";

test("a photo page's logo hidden with logoVisible reads as Tanpa logo, and showing it brings it back", () => {
  for (const design of ["classic", "single-image", "quote-card", "tweet-card", "clean", "stiker", "news-new"]) {
    const logo = photoLogo(design);
    expect([design, photoLogoChoice(logo, { logoVisible: false })]).toEqual([design, "none"]);
    // Hiding leaves the chosen logo stored.
    expect([design, photoLogoPatch(logo, "none")]).toEqual([design, { logoVisible: false }]);
    expect([design, photoLogoPatch(logo, logo.fallback)]).toEqual([design, { logoVisible: true, ...(logo.key ? { [logo.key]: logo.fallback } : {}) }]);
  }
  const classic = photoLogo("classic");
  expect(photoLogoChoice(classic, {})).toBe("dual");
  expect(photoLogoChoice(classic, { logoVariant: "ngobrolin", logoVisible: true })).toBe("ngobrolin");
  expect(photoLogoChoice(classic, { logoVariant: "unknown" })).toBe("dual");
});

test("Bincang always has its bubble: no way to hide it is offered or written", () => {
  const logo = photoLogo("bincang");
  expect(logo.choices.map((choice) => choice.value)).toEqual(["ikon", "teks"]);
  expect(photoLogoChoice(logo, { logoVisible: false })).toBe("ikon");
  expect(photoLogoPatch(logo, "teks")).toEqual({ nkLogo: "teks" });
});

test("a reel design's blocks come from its own fields, in percent of its own size", () => {
  const card = designPart("logo", REELS_CARD_FIELDS as any, { logoWidth: 333 })!;
  const own = Number((REELS_CARD_FIELDS as any[]).find((field) => field.key === "logoWidth").default);
  expect(card.sizeKey).toBe("logoWidth");
  expect(card.size!.value).toBe(333);
  expect(Math.round(own * card.size!.factor)).toBe(100);
  // The bar under the preview says the same number as the panel.
  expect(displaySize(REELS_CARD_SIZES.logo, 333)).toBe(`${Math.round(333 * card.size!.factor)}%`);
  expect(displaySize(MUSIC_SIZES.logo, Number((MUSIC_LYRICS_FIELDS as any[]).find((field) => field.key === "logoWidth").default))).toBe("100%");
  expect(displaySize(REELS_CARD_SIZES.card, 900)).toBe("900 px");
  const highlight = designPart("footer", HIGHLIGHT_FIELDS as any, {})!;
  expect(highlight.choices.map((choice) => choice.value)).toEqual(["none", "official-socials", "logo-single"]);
  expect(highlight.alignKey).toBeUndefined();
  expect(designPart("footer", [], {})).toBeNull();
  // What the blocks show is left out of the design's groups; the finer settings stay there.
  const left = (HIGHLIGHT_FIELDS as any[]).filter((field) => !isBrandField(field)).map((field) => field.key);
  expect(left).not.toContain("logoType");
  expect(left).not.toContain("footerType");
});

test("a footer drawn as text is sized by its letters, not by its box", () => {
  const fields = REELS_CARD_FIELDS as any[];
  expect(footerIsText("text", { socialFooterUrl: "/footer.png" })).toBe(true);
  expect(footerIsText("official-socials", { socialFooterUrl: "" })).toBe(true);
  expect(footerIsText("official-socials", { socialFooterUrl: "/footer.png" })).toBe(false);
  expect(footerIsText("logo-single", { socialFooterUrl: "" })).toBe(false);
  expect(designPart("footer", fields, { footerWidth: 330, footerSize: 18 }, false)!.sizeKey).toBe("footerWidth");
  const text = designPart("footer", fields, { footerWidth: 330, footerSize: 36 }, true)!;
  expect([text.sizeKey, Math.round(text.size!.value * text.size!.factor)]).toEqual(["footerSize", 200]);
  // Highlight draws the handles at one size: no size to offer, and the box keeps its field.
  expect(designPart("footer", HIGHLIGHT_FIELDS as any, {}, true)!.size).toBeUndefined();
  const width = { key: "footerWidth" }, letters = { key: "footerSize" };
  expect([isBrandField(width, true), isBrandField(letters, true)]).toEqual([false, true]);
  expect([isBrandField(width, false), isBrandField(letters, false)]).toEqual([true, false]);
});
