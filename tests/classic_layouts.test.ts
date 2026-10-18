import { describe, expect, test } from "bun:test";
import { renderImageSlideHtml, resolveEditorialStyles, resolveEmphasisWeight, validateEditorialStyleOverrides } from "../packages/template-engine/src";

const classic = (title: string, style: Record<string, any> = {}) => renderImageSlideHtml({
  design: "classic", slideType: "cover", content: { title, badge: "KULTUR", source: "" },
  images: { primary: "https://example.com/a.jpg" }, style,
});
const strongWeight = (html: string) => Number(/\.headline strong\{font-weight:(\d+)/.exec(html)?.[1]);

describe("bold words (emphasis weight)", () => {
  test("auto is one step above the text", () => {
    expect(resolveEmphasisWeight(400)).toBe(500);
    expect(resolveEmphasisWeight(700, "auto")).toBe(800);
    expect(resolveEmphasisWeight(900)).toBe(900);
    expect(resolveEmphasisWeight(400, 700)).toBe(700);
  });

  test("Classic: regular title with **marked** words gets Medium by default", () => {
    expect(strongWeight(classic("Naruto **Cafe** dibuka"))).toBe(500);
  });

  test("Classic: a picked weight wins", () => {
    expect(strongWeight(classic("Naruto **Cafe** dibuka", { headline: { emphasisWeight: 800 } }))).toBe(800);
    expect(strongWeight(classic("Naruto **Cafe** dibuka", { headline: { fontWeight: 700 } }))).toBe(800);
  });

  test("stored values are tidied and checked", () => {
    expect(resolveEditorialStyles({ headline: { emphasisWeight: 650 } }, "classic").headline.emphasisWeight).toBe(700);
    expect(resolveEditorialStyles({}, "classic").headline.emphasisWeight).toBe("auto");
    expect(validateEditorialStyleOverrides({ headline: { emphasisWeight: 300 } })).toContain("emphasisWeight");
    expect(validateEditorialStyleOverrides({ headline: { emphasisWeight: "auto" } })).toBeNull();
  });
});
