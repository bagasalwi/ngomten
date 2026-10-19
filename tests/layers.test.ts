import { describe, expect, test } from "bun:test";
import { EMPTY_BRAND, makeLayer, normalizeLayerDoc, renderImageSlideHtml, type LayerDoc } from "../packages/template-engine/src";

const doc = (): LayerDoc => ({
  version: 1, format: "4:5", background: "#101010",
  layers: [
    makeLayer("image", { x: 0, y: 0, w: 1080, h: 700, media: "image" }, "photo"),
    makeLayer("badge", { x: 40, y: 740, w: 900, h: 44 }, "badge"),
    makeLayer("text", { bind: "title", x: 40, y: 800, w: 1000, h: 300, size: 72, autoFit: true, emph: "#ff0000" }, "title"),
    makeLayer("text", { bind: "source", x: 40, y: 1200, w: 600, h: 40, size: 20 }, "source"),
    makeLayer("rect", { x: 10, y: 10, w: 100, h: 100, hidden: true }, "gone"),
  ],
});
const render = (d: LayerDoc, content: Record<string, any> = {}, extra: Record<string, any> = {}) => renderImageSlideHtml({
  design: "layers", slideType: "cover", content: { title: "Halo **dunia**", badge: "Anime, Film", source: "Sumber: X", ...content },
  images: { primary: "https://example.com/a.jpg" }, style: { layerDoc: d }, brand: EMPTY_BRAND, ...extra,
});

describe("layer templates", () => {
  test("bound texts, badges and photos come from the content", () => {
    const html = render(doc());
    expect(html).toContain('data-design="layers"');
    expect(html).toContain("aspect-ratio:1080/1350");
    expect(html).toContain(">Anime</span>");
    expect(html).toContain(">Film</span>");
    expect(html).toContain('Halo <strong style="font-weight:900;color:#ff0000">dunia</strong>');
    expect(html).toContain("Sumber: X");
    expect(html).toContain('src="https://example.com/a.jpg"');
    expect(html).toContain('data-fit="29"');
    expect(html).not.toContain('data-layer="gone"');
    // 40 px of a 1080 canvas
    expect(html).toContain("left:3.7037cqw");
  });

  test("the editor's focus point wins over the layer's", () => {
    expect(render(doc(), { cropX: 20, cropY: 80 })).toContain("object-position:20% 80%");
  });

  test("the preview marks photo layers as image slots", () => {
    const html = render(doc(), {}, { imageSlots: true, slideId: "s1", images: {} });
    expect(html).toContain('data-slot="slides.s1.image"');
    expect(html).toContain("ms-slot-ph");
  });

  test("normalize keeps known keys and repairs bad values", () => {
    const result = normalizeLayerDoc({ format: "9:16", background: "red", layers: [
      { type: "text", id: "a b<", x: "12", size: 9999, color: "javascript:x", font: "comic", bind: "title", evil: 1 },
      { type: "script" },
    ] });
    expect("doc" in result).toBe(true);
    if (!("doc" in result)) return;
    expect(result.doc.format).toBe("9:16");
    expect(result.doc.background).toBe("#FFFFFF");
    expect(result.doc.layers).toHaveLength(1);
    const [l] = result.doc.layers;
    expect(l.id).toBe("ab");
    expect(l.x).toBe(12);
    expect(l.size).toBe(600);
    expect(l.color).toBe("#000000");
    expect(l.font).toBe("inter");
    expect((l as any).evil).toBeUndefined();
  });

  test("texts are escaped", () => {
    const d = doc();
    d.layers.push(makeLayer("text", { text: '<img src=x onerror=alert(1)>' }, "free"));
    expect(render(d)).not.toContain("<img src=x");
  });

  test("a missing document renders a notice instead of failing", () => {
    expect(renderImageSlideHtml({ design: "layers", content: {}, images: {}, style: {} })).toContain("Template tidak ditemukan");
  });
});
