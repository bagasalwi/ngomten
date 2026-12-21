import { describe, expect, test } from "bun:test";
import { relativeLuminance, renderShareStoryHtml, resolveStoryLook, shareStoryHint } from "../packages/template-engine/src/share-story";

describe("the \"Post baru\" Story card's bottom line", () => {
  test("with Instagram's post sticker (session accounts) it says to tap", () => {
    expect(shareStoryHint({ tappable: true, username: "mokultur" })).toBe("Ketuk untuk lihat post");
  });

  test("without a sticker (Meta token: the API has none) it points to the profile instead", () => {
    expect(shareStoryHint({ tappable: false, username: "mokultur" })).toBe("Lihat post lengkapnya di profil @mokultur");
    expect(shareStoryHint({ tappable: false, username: "@mokultur" })).toBe("Lihat post lengkapnya di profil @mokultur");
    expect(shareStoryHint({ tappable: false, username: null })).toBe("Lihat post lengkapnya di profil");
  });

  test("the card draws the line it is given, and the tap line only when none is given", () => {
    const html = renderShareStoryHtml({ imageUrl: "x.jpg", aspect: 0.8, hint: "Lihat post lengkapnya di profil @mokultur" });
    expect(html).toContain(">Lihat post lengkapnya di profil @mokultur<");
    expect(html).not.toContain("Ketuk untuk lihat post");
    expect(renderShareStoryHtml({ imageUrl: "x.jpg", aspect: 0.8 })).toContain(">Ketuk untuk lihat post<");
  });
});

describe("the Story card's background and contrast", () => {
  test("relative luminance of a #RRGGBB colour", () => {
    expect(relativeLuminance("#FFFFFF")).toBeCloseTo(1, 5);
    expect(relativeLuminance("#000000")).toBe(0);
    expect(relativeLuminance("red")).toBeNull();
  });

  test("the blurred picture keeps today's look", () => {
    expect(resolveStoryLook({ kind: "blur" }, { highlight: "#F1FF32", ink: "#111111", hasDarkLogo: true })).toEqual({ backgroundColor: null, textColor: "#FFFFFF", logo: "normal", labelColor: "#F1FF32", labelTextColor: "#111111" });
  });

  test("Warna brand on a palette whose colours are all light (Malam) is near-black, not white", () => {
    const look = resolveStoryLook({ kind: "brand" }, { ink: "#F8FAFC", accent: "#38BDF8", highlight: "#FDE047", hasDarkLogo: true });
    expect(look).toMatchObject({ backgroundColor: "#0B0B0F", textColor: "#FFFFFF", logo: "dark" });
  });

  test("Warna brand takes the darkest dark colour of the brand", () => {
    expect(resolveStoryLook({ kind: "brand" }, { ink: "#111827", highlight: "#F1FF32", hasDarkLogo: false })).toMatchObject({ backgroundColor: "#111827", textColor: "#FFFFFF", logo: "normal" });
  });

  test("a light own colour gets near-black text and the normal logo", () => {
    expect(resolveStoryLook({ kind: "color", color: "#FDE047" }, { hasDarkLogo: true })).toMatchObject({ backgroundColor: "#FDE047", textColor: "#0B0B0F", logo: "normal" });
  });

  test("a label as dark as the background swaps to the text colour", () => {
    expect(resolveStoryLook({ kind: "brand" }, { highlight: "#1E1B4B", ink: "#FFFFFF", hasDarkLogo: false })).toMatchObject({ backgroundColor: "#1E1B4B", labelColor: "#FFFFFF", labelTextColor: "#1E1B4B" });
  });

  test("a flat background replaces the blur, and the line takes the text colour", () => {
    const flat = renderShareStoryHtml({ imageUrl: "x.jpg", aspect: 0.8, backgroundColor: "#FDE047", textColor: "#0B0B0F" });
    expect(flat).toContain("background:#FDE047");
    expect(flat).not.toContain('class="bg"');
    expect(flat).toMatch(/\.hint\{[^}]*color:#0B0B0F/);
    expect(renderShareStoryHtml({ imageUrl: "x.jpg", aspect: 0.8 })).toContain('class="bg"');
  });

  test("label and line are escaped", () => {
    const html = renderShareStoryHtml({ imageUrl: "x.jpg", aspect: 0.8, label: "<script>alert(1)</script>", hint: "<img src=x onerror=alert(1)>" });
    expect(html).not.toContain("<script>alert(1)");
    expect(html).not.toContain("<img src=x");
  });
});

// Final review: the label pill was taken from the brand as is, so the real Malam palette (ink
// #F8FAFC on highlight #FACC15) gave a label at 1.46:1, and a white "Warna sendiri" hid the pill.
describe("the Story label stays readable", () => {
  const malam = { ink: "#F8FAFC", accent: "#38BDF8", highlight: "#FACC15", hasDarkLogo: true };
  const { contrastRatio } = require("../packages/template-engine/src/brand-setup") as typeof import("../packages/template-engine/src/brand-setup");
  test("the label text reads on its pill for Malam, whatever the background", () => {
    for (const background of [{ kind: "blur" }, { kind: "brand" }, { kind: "color", color: "#FFFFFF" }, { kind: "color", color: "#0F172A" }] as const) {
      const look = resolveStoryLook(background, malam);
      expect(contrastRatio(look.labelColor, look.labelTextColor)).toBeGreaterThanOrEqual(4.5);
    }
  });
  test("a pill close to the background turns into the line's colour", () => {
    const look = resolveStoryLook({ kind: "color", color: "#FFFFFF" }, malam);
    expect(contrastRatio(look.labelColor, look.backgroundColor!)).toBeGreaterThanOrEqual(1.5);
    expect(look.labelColor).toBe(look.textColor);
  });
  test("a brand whose label already reads keeps its colours (old posts look the same)", () => {
    const look = resolveStoryLook({ kind: "blur" }, { ink: "#000000", accent: "#F1FF32", hasDarkLogo: false });
    expect([look.labelColor, look.labelTextColor]).toEqual(["#F1FF32", "#000000"]);
  });
});
