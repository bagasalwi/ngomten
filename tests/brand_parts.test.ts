import { expect, test } from "bun:test";
import { designPart, isBrandField, photoLogo, photoLogoChoice, photoLogoPatch } from "../apps/web/src/lib/brand-parts";
import { HIGHLIGHT_FIELDS, REELS_CARD_FIELDS } from "../packages/template-engine/src";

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
  const highlight = designPart("footer", HIGHLIGHT_FIELDS as any, {})!;
  expect(highlight.choices.map((choice) => choice.value)).toEqual(["none", "official-socials", "logo-single"]);
  expect(highlight.alignKey).toBeUndefined();
  expect(designPart("footer", [], {})).toBeNull();
  // What the blocks show is left out of the design's groups; the finer settings stay there.
  const left = (HIGHLIGHT_FIELDS as any[]).filter((field) => !isBrandField(field)).map((field) => field.key);
  expect(left).not.toContain("logoType");
  expect(left).not.toContain("footerType");
});
