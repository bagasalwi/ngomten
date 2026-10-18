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

describe("Classic photo area (mediaLayout)", () => {
  const page = (content: Record<string, unknown>, secondary?: string) => renderImageSlideHtml({
    design: "classic", slideType: "textImage", content: { heading: "Judul", ...content },
    images: { primary: "https://example.com/a.jpg", secondary }, imageSlots: true, slideId: "s1", style: {},
  });

  test("single keeps one photo slot", () => {
    const html = page({});
    expect(html).toContain('data-slot="slides.s1.image"');
    expect(html).not.toContain("slides.s1.secondaryImage");
  });

  test("split side by side and stacked: two photo slots", () => {
    for (const layout of ["split-x", "split-y"]) {
      const html = page({ mediaLayout: layout }, "https://example.com/b.jpg");
      expect(html).toContain(`media--${layout}`);
      expect(html).toContain('data-slot="slides.s1.image"');
      expect(html).toContain('data-slot="slides.s1.secondaryImage"');
      expect(html).toContain("https://example.com/b.jpg");
    }
  });

  test("split without a second photo shows an empty slot to fill", () => {
    const html = page({ mediaLayout: "split-x" });
    expect(html).toContain('data-slot="slides.s1.secondaryImage"');
    expect(html).toContain("media-panel--empty");
  });

  test("circle puts the second photo in a round inset at the chosen corner", () => {
    const html = page({ mediaLayout: "circle", circlePosition: "top-right" }, "https://example.com/c.jpg");
    expect(html).toContain("inset inset--top-right");
    expect(html).toContain("https://example.com/c.jpg");
  });

  test("other designs and unknown values stay single", () => {
    expect(page({ mediaLayout: "weird" })).not.toContain(`class="media media--`);
    const spotlight = renderImageSlideHtml({ design: "spotlight", slideType: "cover", content: { title: "x", mediaLayout: "split-x" }, images: { primary: "https://example.com/a.jpg" }, style: {} });
    expect(spotlight).not.toContain(`class="media media--`);
  });
});
