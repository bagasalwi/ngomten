import { expect, test } from "bun:test";
import {
  IMAGE_DESIGNS,
  renderNewsNewHtml,
  templateRegistry,
} from "../packages/template-engine/src";
import { MOKULTUR } from "./helpers/mokultur-brand";

test("Mokultur News New is a single-output image template with three source slots", () => {
  const template = templateRegistry.get("tmpl_news_new_images");
  const design = IMAGE_DESIGNS.find((item) => item.id === "tmpl_news_new_images");
  expect(template?.dimensions).toEqual({ width: 1080, height: 1350 });
  expect(template?.slideTypes?.cover.fields.filter((field) => field.type === "asset")).toHaveLength(3);
  expect(design?.allowedModes).toEqual(["single"]);
  expect(design?.maxSingleSources).toBe(3);
});

test("Mokultur News New renders adaptive panels and escapes editorial copy", () => {
  const one = renderNewsNewHtml({
    highlight: "Anime & Film",
    headline: "Judul <script>rusak</script>",
    summary: "Ringkasan aman",
    images: [{ url: "/one.jpg", cropX: 20, cropY: 80 }],
  });
  const three = renderNewsNewHtml({
    headline: "Berita terbaru",
    images: [{ url: "/one.jpg" }, { url: "/two.jpg" }, { url: "/three.jpg" }],
  });
  expect(one).toContain("count-1");
  expect(one).toContain("object-position:20% 80%");
  expect(one).not.toContain("<script>rusak</script>");
  expect(three).toContain("count-3");
  expect(three.match(/class=\"panel panel-/g)).toHaveLength(3);
  expect(three).toContain("#F1FF32");
});

test("Mokultur News New uses a flat copy panel, centered logo, and compact editable category", () => {
  const html = renderNewsNewHtml({
    highlight: "Kategori pilihan",
    logoUrl: MOKULTUR.primaryLogoUrl, brand: MOKULTUR,
    headline: "Berita terbaru",
    images: [{ url: "/one.jpg" }],
  });
  expect(html).toContain("left:50%;top:3.2%");
  expect(html).toContain("transform:translateX(-50%)");
  expect(html).not.toContain(".copy:before");
  expect(html).toContain(`font-size:${20 / 10.8}cqw`);
  // Each category is a badge of its own (category-badges.ts), in one row.
  expect(html).toContain('<div class="editorial-category-row"><span class="highlight">Kategori pilihan</span></div>');
});
