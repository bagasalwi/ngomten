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

describe("layer template pages", () => {
  const paged = (): LayerDoc => ({
    ...doc(),
    pages: [{ id: "isi", name: "Isi", background: "#F1FF32", layers: [makeLayer("text", { bind: "subtitle", x: 40, y: 40, w: 900, h: 200 }, "body")] }],
  });
  test("a slide shows the page it names, else the first", () => {
    const second = render(paged(), { layerPage: "isi", subtitle: "Isi halaman dua" });
    expect(second).toContain("background:#F1FF32");
    expect(second).toContain("Isi halaman dua");
    expect(second).not.toContain('data-layer="title"');
    const first = render(paged(), { layerPage: "nope" });
    expect(first).toContain('data-layer="title"');
  });
  test("normalize keeps pages, ids unique across pages", () => {
    const result = normalizeLayerDoc({ format: "4:5", layers: [{ type: "rect", id: "a" }], pages: [{ id: "x", layers: [{ type: "rect", id: "a" }] }, { id: "x", layers: [] }] });
    if (!("doc" in result)) throw new Error("expected doc");
    expect(result.doc.pages).toHaveLength(2);
    expect(result.doc.pages![1].id).not.toBe("x");
    expect(result.doc.pages![0].layers[0].id).not.toBe("a");
  });
});

describe("layer templates in output plans", () => {
  test("Buat juga: a design as a single image and as a carousel (one slide per page)", async () => {
    const { buildRequestedOutputInputs } = await import("../apps/web/src/lib/server/output-plan");
    const { parseOutputRequests, templatesForFormat } = await import("../apps/web/src/lib/output-formats");
    const template = { id: "lt1", name: "Poster", doc: { ...doc(), pages: [{ id: "isi", name: "Isi", background: "#FFFFFF", layers: [] }] } };
    expect(templatesForFormat("carousel", [], [{ id: "lt1", name: "Poster", pages: 2 }])[0]).toEqual({ id: "layer:lt1", name: "Poster" });
    expect(templatesForFormat("carousel", [], [{ id: "lt2", name: "Satu", pages: 1 }])).toHaveLength(0);
    expect(parseOutputRequests([{ format: "single", templateId: "layer:lt1" }]).error).toBeDefined();
    const parsed = parseOutputRequests([{ format: "carousel", templateId: "layer:lt1" }, { format: "single", templateId: "layer:lt1" }], { allowLayers: true });
    expect(parsed.error).toBeUndefined();
    const inputs = buildRequestedOutputInputs({ contentId: "c1", requests: parsed.requests!, title: "Judul", summary: "Ringkas", sourceAssetIds: ["a1", "a2", "a3"], layerTemplates: new Map([["layer:lt1", template]]) });
    const [carousel, single] = inputs;
    expect(carousel.templateId).toBe("tmpl_layers");
    expect(carousel.initialSlides!.map((slide) => slide.content.layerPage ?? "")).toEqual(["", "isi", "isi"]);
    expect(carousel.config!.layerDoc).toEqual(template.doc);
    expect(single.initialSlides).toHaveLength(1);
    expect(single.initialSlides![0].content.secondaryImage).toBe("a2");
    expect(buildRequestedOutputInputs({ contentId: "c1", requests: parsed.requests!, title: "", summary: "" })).toHaveLength(0);
  });
});

describe("layer template reels", () => {
  const reel = (): LayerDoc => ({ version: 1, format: "9:16", background: "#F1FF32", layers: [
    makeLayer("text", { text: "Bawah", x: 0, y: 0, w: 500, h: 100 }, "below"),
    makeLayer("video", { x: 60, y: 260, w: 961, h: 960, radius: 48 }, "vid"),
    makeLayer("rect", { x: 40, y: 1180, w: 1000, h: 520 }, "card"),
  ] });
  test("under keeps the background and what is below the video; over the rest on a clear page", async () => {
    const { renderLayersHtml } = await import("../packages/template-engine/src");
    const under = renderLayersHtml({ doc: reel(), content: {}, images: {}, part: "under" });
    const over = renderLayersHtml({ doc: reel(), content: {}, images: {}, part: "over" });
    expect(under).toContain('data-layer="below"');
    expect(under).not.toContain('data-layer="card"');
    expect(under).toContain("background:#F1FF32");
    expect(over).toContain('data-layer="card"');
    expect(over).not.toContain('data-layer="below"');
    expect(over).toContain("background:transparent");
    expect(over).not.toContain('data-layer="vid"');
  });
  test("the video box is even and rounded through a mask; without a video layer it fills the canvas", async () => {
    const { layersReelFilter, layersReelVideoBox } = await import("../packages/template-engine/src");
    expect(layersReelVideoBox(reel())).toMatchObject({ x: 60, y: 260, w: 962, h: 960, radius: 48, fromLayer: true });
    const { graph, mask } = layersReelFilter(reel(), { x: 20 });
    expect(mask).toBe(true);
    // Cut to the box's shape around the focus point first, then scaled to the box.
    expect(graph).toContain("crop=w='min(iw,ih*962/960)':h='min(ih,iw*960/962)':x='(iw-ow)*0.2000':y='(ih-oh)*0.5000',scale=962:960");
    expect(graph).toContain("overlay=60:260");
    const plain = { ...reel(), layers: [] };
    expect(layersReelVideoBox(plain)).toMatchObject({ x: 0, y: 0, w: 1080, h: 1920, fromLayer: false });
    expect(layersReelFilter(plain).mask).toBe(false);
  });
});
