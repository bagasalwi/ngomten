import { expect, test } from "bun:test";
import { getClassicWhiteLayout } from "../packages/template-engine/src/classic-white-layout";
import { renderClassicWhiteSlideHtml } from "../apps/image-renderer/src/templates/classic-white-slide";

test("Classic White layout stays inside portrait canvases for every variant", () => {
  for (const variant of ["classic", "headline-first", "photo-focus", "editorial-summary"] as const) {
    const layout = getClassicWhiteLayout(1080, 1350, variant);
    for (const rect of Object.values(layout)) {
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.y).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.width).toBeLessThanOrEqual(1080);
      expect(rect.y + rect.height).toBeLessThanOrEqual(1350);
    }
    expect(layout.source.y + layout.source.height).toBeLessThanOrEqual(layout.footer.y);
  }
});

test("Classic White variants change media composition", () => {
  expect(getClassicWhiteLayout(1080, 1350, "headline-first").media.y)
    .not.toBe(getClassicWhiteLayout(1080, 1350, "photo-focus").media.y);
});

test("Classic White image HTML escapes editorial text", () => {
  const html = renderClassicWhiteSlideHtml({ width: 1080, height: 1350, headline: "<script>alert(1)</script>", source: "A & B", slideNumber: 1, totalSlides: 1 });
  expect(html).not.toContain("<script>alert(1)</script>");
  expect(html).toContain("&lt;script&gt;");
  expect(html).toContain("A &amp; B");
});
