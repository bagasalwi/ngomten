import { describe, expect, test } from "bun:test";
import {
  LAYER_CUTS, LAYER_ICON_IDS, LAYER_ICONS, LAYER_SHAPES, MAX_LAYER_PAGES, designImageKey, isDesignImageKey, layerDocFromImages, layerDocUsesSecondImage, layerPreviewTask, makeLayer,
  nearestLayerFormat, normalizeLayerDoc, renderLayersHtml, resizeLayerDoc,
  type Layer, type LayerDoc,
} from "../packages/template-engine/src";

const post = (layers: Layer[], format: LayerDoc["format"] = "4:5"): LayerDoc => ({ version: 1, format, background: "#FFFFFF", layers });
const draw = (layers: Layer[], primary?: string) => renderLayersHtml({ doc: post(layers), content: { title: "Judul" }, images: { primary } });
const clean = (doc: unknown) => { const parsed = normalizeLayerDoc(doc); if ("error" in parsed) throw new Error(parsed.error); return parsed.doc; };
const layerOf = (doc: LayerDoc, id: string) => doc.layers.find((l) => l.id === id)!;

describe("gradasi", () => {
  test("a plain fill is drawn as before", () => {
    const out = draw([makeLayer("rect", { fill: "#112233" }, "a")]);
    expect(out).toContain("background:#112233");
    expect(out).not.toContain("linear-gradient(180deg");
  });
  test("linear and radial run from the fill to the second colour", () => {
    expect(draw([makeLayer("rect", { fill: "#112233", fill2: "#AABBCC", grad: "linear", gradAngle: 90 }, "a")])).toContain("background:linear-gradient(90deg,#112233,#AABBCC)");
    expect(draw([makeLayer("ellipse", { fill: "#112233", fill2: "#AABBCC", grad: "radial" }, "a")])).toContain("background:radial-gradient(circle at 50% 50%,#112233,#AABBCC)");
  });
  test("the second colour may be transparent (a scrim over a photo)", () => {
    expect(draw([makeLayer("rect", { fill: "#000000", fill2: "transparent", grad: "linear", gradAngle: 0 }, "a")])).toContain("linear-gradient(0deg,#000000,transparent)");
  });
  test("a layer without a fill gets no gradient, and a pattern is drawn over the gradient", () => {
    expect(draw([makeLayer("rect", { fill: "transparent", grad: "linear" }, "a")])).not.toContain("linear-gradient(180deg");
    expect(draw([makeLayer("rect", { fill: "#112233", fill2: "#445566", grad: "linear", pattern: "halftone" }, "a")])).toMatch(/radial-gradient\(circle,[^;]*,linear-gradient\(180deg,#112233,#445566\)/);
  });
  test("a stored document keeps the gradient, with odd values repaired", () => {
    const doc = clean(post([{ ...makeLayer("rect", {}, "a"), grad: "linear", fill2: "#aabbcc", gradAngle: 999 }, { ...makeLayer("rect", {}, "b"), grad: "spiral" as any, fill2: "red" }]));
    expect(doc.layers.map((l) => [l.grad, l.fill2, l.gradAngle])).toEqual([["linear", "#aabbcc", 360], ["", "#FFFFFF", 180]]);
  });
});

describe("bentuk and bingkai foto", () => {
  test("every cut of the list is a clip path", () => {
    for (const shape of ["triangle", "diamond", "hexagon", "star", "arrow", "burst", "torn"] as const) {
      expect(LAYER_SHAPES[shape]).toBeTruthy();
      expect(LAYER_CUTS[shape]).toMatch(/^polygon\(/);
    }
    expect(LAYER_CUTS.bubble).toBeUndefined();
  });
  test("a box is cut on an inner box, in its fill", () => {
    const out = draw([makeLayer("rect", { shape: "star", fill: "#E8312B" }, "a")]);
    expect(out).toContain(`clip-path:${LAYER_CUTS.star};background:#E8312B`);
  });
  test("a photo is cut to the shape, without corners, outline or shadow", () => {
    const out = draw([makeLayer("image", { shape: "hexagon", radius: 999, strokeW: 8, shadow: 20 }, "p")], "https://example.test/a.jpg");
    const tag = /<div class="ly" data-layer="p"[^>]*>/.exec(out)![0];
    expect(tag).toContain(`clip-path:${LAYER_CUTS.hexagon}`);
    expect(tag).not.toContain("drop-shadow");
    expect(tag).not.toContain("border-radius");
    expect(out).not.toContain("inset 0 0 0");
  });
  test("a plain photo and the video box are not cut", () => {
    expect(draw([makeLayer("image", {}, "p")], "https://example.test/a.jpg")).not.toContain("clip-path");
    expect(draw([makeLayer("video", { shape: "star" }, "v")], "https://example.test/a.jpg")).not.toContain("clip-path");
  });
});

describe("ikon", () => {
  test("an icon layer draws its glyph in the layer's colours and line weight", () => {
    const out = draw([makeLayer("icon", { icon: "heart", color: "#E5482D", fill: "#FFE86A", weight: 600 }, "i")]);
    expect(out).toContain('viewBox="0 0 24 24" fill="#FFE86A" stroke="#E5482D" stroke-width="3"');
    expect(out).toContain(LAYER_ICONS.heart.body);
  });
  test("without a fill the glyph is lines only", () => {
    expect(draw([makeLayer("icon", {}, "i")])).toContain('fill="none" stroke="#111111" stroke-width="2"');
  });
  test("an unknown glyph becomes the default, and other layers carry none", () => {
    const doc = clean(post([{ ...makeLayer("icon", {}, "i"), icon: "<script>" }, { ...makeLayer("rect", {}, "r"), icon: "heart" }]));
    expect(doc.layers.map((l) => l.icon)).toEqual(["star", ""]);
  });
  test("icons are decoration: no panel of their own in the content editors", () => {
    expect(layerPreviewTask(makeLayer("icon"))).toBe("");
  });
  test("the set has labels and bodies made of plain shapes only", () => {
    expect(LAYER_ICON_IDS.length).toBeGreaterThanOrEqual(40);
    for (const id of LAYER_ICON_IDS) {
      expect(LAYER_ICONS[id].label.length).toBeGreaterThan(1);
      expect(LAYER_ICONS[id].body).toMatch(/^(<(path|circle|rect|line|polyline|polygon|ellipse)( [a-z0-9-]+="[^"<>]*")*\/>)+$/);
    }
  });
});

describe("resizeLayerDoc", () => {
  const design = () => post([
    makeLayer("image", { x: 0, y: 0, w: 1080, h: 1350 }, "photo"),
    makeLayer("logo", { x: 60, y: 60, w: 320, h: 80 }, "logo"),
    makeLayer("rect", { x: 60, y: 900, w: 960, h: 330, fill: "#FFFFFF", radius: 40, group: "Kartu" }, "card"),
    makeLayer("text", { bind: "title", x: 100, y: 940, w: 880, h: 250, size: 64, group: "Kartu" }, "title"),
    makeLayer("footer", { x: 420, y: 1270, w: 600, h: 34 }, "foot"),
  ]);

  test("the same canvas is returned as it is", () => {
    const doc = design();
    expect(resizeLayerDoc(doc, "4:5")).toBe(doc);
  });
  test("what spans the canvas is stretched to the new one", () => {
    for (const [format, height] of [["9:16", 1920], ["1:1", 1080]] as const) {
      const photo = layerOf(resizeLayerDoc(design(), format), "photo");
      expect([photo.x, photo.y, photo.w, photo.h]).toEqual([0, 0, 1080, height]);
    }
  });
  test("a taller canvas keeps sizes; top things stay near the top and bottom things near the bottom", () => {
    const tall = resizeLayerDoc(design(), "9:16"), k = 1920 / 1350;
    const logo = layerOf(tall, "logo"), foot = layerOf(tall, "foot"), card = layerOf(tall, "card");
    expect([logo.w, logo.h, logo.x]).toEqual([320, 80, 60]);
    expect(logo.y).toBe(Math.round(60 * k));
    expect(1920 - (foot.y + foot.h)).toBe(Math.round((1350 - 1304) * k));
    expect([card.w, card.h]).toEqual([960, 330]);
    expect(1920 - (card.y + card.h)).toBe(Math.round((1350 - 1230) * k));
  });
  test("a shorter canvas shrinks clusters together, and a card keeps what sits on it", () => {
    const square = resizeLayerDoc(design(), "1:1"), s = Math.sqrt(1080 / 1350);
    const card = layerOf(square, "card"), title = layerOf(square, "title");
    expect(card.w).toBe(Math.round(960 * s));
    expect(title.size).toBe(Math.round(64 * s));
    expect(title.x).toBeGreaterThanOrEqual(card.x);
    expect(title.y).toBeGreaterThanOrEqual(card.y);
    expect(title.x + title.w).toBeLessThanOrEqual(card.x + card.w + 1);
    expect(title.y + title.h).toBeLessThanOrEqual(card.y + card.h + 1);
    for (const l of square.layers) { expect(l.y).toBeGreaterThanOrEqual(0); expect(l.y + l.h).toBeLessThanOrEqual(1080); }
  });
  test("a layer joins the shape it sits on without a part name", () => {
    const doc = post([makeLayer("ellipse", { x: 800, y: 1100, w: 200, h: 200 }, "dot"), makeLayer("icon", { x: 850, y: 1150, w: 100, h: 100 }, "icon")], "4:5");
    const square = resizeLayerDoc(doc, "1:1");
    const dot = layerOf(square, "dot"), icon = layerOf(square, "icon");
    expect(Math.abs((icon.x + icon.w / 2) - (dot.x + dot.w / 2))).toBeLessThanOrEqual(1);
    expect(Math.abs((icon.y + icon.h / 2) - (dot.y + dot.h / 2))).toBeLessThanOrEqual(1);
    // On the right of the canvas it keeps its right edge.
    expect(dot.x + dot.w).toBe(1000);
  });
  test("every page is resized and the result is a clean document", () => {
    const doc = { ...design(), pages: [{ id: "p2", name: "Isi", background: "#000000", layers: [makeLayer("text", { x: 80, y: 1100, w: 900, h: 160 }, "t2")] }] };
    const tall = resizeLayerDoc(doc, "9:16");
    expect(tall.format).toBe("9:16");
    expect(tall.pages![0].layers[0].y).toBe(1920 - Math.round((1350 - 1260) * (1920 / 1350)) - 160);
    expect(clean(tall)).toEqual(tall);
    // The original is left alone.
    expect(doc.format).toBe("4:5");
    expect(doc.layers[0].h).toBe(1350);
  });
});

describe("gambar tetap", () => {
  const key = designImageKey("ws_demo", "0123456789ABCDEF0123456789abcdef0123456789abcdef", "png");

  test("the key says where the file is, and nothing else passes for one", () => {
    expect(key).toBe("design-images/ws_demo/0123456789abcdef0123456789abcdef.png");
    expect(isDesignImageKey(key)).toBe(true);
    for (const other of ["", "social/ws_demo/0123456789abcdef0123456789abcdef.png", "design-images/ws_demo/../x.png", `${key}?x=1`, `/api/storage/${key}`, "https://example.test/a.png", "design-images/ws_demo/0123456789abcdef.png", "design-images/ws_demo/0123456789abcdef0123456789abcdef.svg", 7, null]) {
      expect(isDesignImageKey(other)).toBe(false);
    }
  });
  test("a picture layer draws its file from the app's storage route, whole by default", () => {
    const out = draw([makeLayer("picture", { src: key }, "g")]);
    expect(out).toContain(`<img src="/api/storage/${key}" alt="" style="object-fit:contain;object-position:50% 50%">`);
  });
  test("the render browsers load it from their asset origin", () => {
    const out = renderLayersHtml({ doc: post([makeLayer("picture", { src: key }, "g")]), content: {}, images: {}, fontOrigin: "http://mokusocial-render.invalid" });
    expect(out).toContain(`<img src="http://mokusocial-render.invalid/${key}"`);
  });
  test("corners, a cut and a shadow that follows what is drawn", () => {
    const out = draw([makeLayer("picture", { src: key, radius: 40, shadow: 20, shape: "star", fit: "cover", fx: 20, fy: 80 }, "g")]);
    const tag = /<div class="ly" data-layer="g"[^>]*>/.exec(out)![0];
    expect(tag).toContain("filter:drop-shadow(");
    expect(tag).not.toContain("overflow:hidden");
    expect(out).toContain(`object-fit:cover;object-position:20% 80%;clip-path:${LAYER_CUTS.star}">`);
  });
  test("a stored document keeps only keys of a design's own, on picture layers only", () => {
    const doc = clean(post([
      { ...makeLayer("picture", {}, "a"), src: key },
      { ...makeLayer("picture", {}, "b"), src: "social/ws_demo/0123456789abcdef0123456789abcdef.png" },
      { ...makeLayer("rect", {}, "c"), src: key },
    ]));
    expect(doc.layers.map((l) => l.src)).toEqual([key, "", ""]);
    expect(doc.layers[0].fit).toBe("contain");
    // Without a file the layer draws an empty box, never a broken picture.
    expect(draw([doc.layers[1]])).not.toContain("<img");
  });
  test("it is decoration: no panel in the content editors and no image slot of the content", () => {
    const layer = makeLayer("picture", { src: key }, "g");
    expect(layerPreviewTask(layer)).toBe("");
    expect(layerDocUsesSecondImage(post([layer]))).toBe(false);
    expect(renderLayersHtml({ doc: post([layer]), content: {}, images: {}, imageSlots: true, hitTargets: true })).not.toContain('data-layer="g" data-');
  });
  test("a picture that spans the canvas stretches with it; a sticker keeps its size on a taller one", () => {
    const tall = resizeLayerDoc(post([makeLayer("picture", { src: key, x: 0, y: 0, w: 1080, h: 1350, fit: "cover" }, "bg"), makeLayer("picture", { src: key, x: 800, y: 60, w: 200, h: 200 }, "st")]), "9:16");
    const bg = layerOf(tall, "bg"), sticker = layerOf(tall, "st");
    expect([bg.y, bg.h]).toEqual([0, 1920]);
    expect([sticker.w, sticker.h]).toEqual([200, 200]);
  });
});

describe("impor desain", () => {
  const file = (n: number) => designImageKey("ws_demo", n.toString(16).padStart(32, "0"), "jpg");

  test("the canvas is the one closest to the picture", () => {
    expect(nearestLayerFormat(1080, 1350)).toBe("4:5");
    expect(nearestLayerFormat(2000, 2000)).toBe("1:1");
    expect(nearestLayerFormat(1080, 1920)).toBe("9:16");
    expect(nearestLayerFormat(1920, 1080)).toBe("1:1");
    expect(nearestLayerFormat(0, 0)).toBe("4:5");
  });
  test("each picture is a page with a locked background that fills the canvas", () => {
    const doc = layerDocFromImages([{ src: file(1), width: 1080, height: 1920 }, { src: file(2), width: 1080, height: 1920 }, { src: "not-a-key", width: 10, height: 10 }]);
    expect(doc.format).toBe("9:16");
    expect(doc.layers).toHaveLength(1);
    const { type, src, x, y, w, h, fit, locked } = doc.layers[0];
    expect({ type, src, x, y, w, h, fit, locked }).toEqual({ type: "picture", src: file(1), x: 0, y: 0, w: 1080, h: 1920, fit: "cover", locked: true });
    expect(doc.pages).toHaveLength(1);
    expect(doc.pages![0].layers[0].src).toBe(file(2));
    expect(clean(doc)).toEqual(doc);
  });
  test("one picture is a single page, more than the page limit is cut off, none is an empty design", () => {
    expect(layerDocFromImages([{ src: file(1), width: 1080, height: 1080 }]).pages).toBeUndefined();
    const many = layerDocFromImages(Array.from({ length: 14 }, (_, i) => ({ src: file(i + 1), width: 1080, height: 1350 })));
    expect(1 + many.pages!.length).toBe(MAX_LAYER_PAGES);
    expect(layerDocFromImages([])).toEqual({ version: 1, format: "4:5", background: "#FFFFFF", layers: [] });
  });
});
