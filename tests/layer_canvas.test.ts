import { describe, expect, test } from "bun:test";
import { makeLayer, type LayerDoc } from "../packages/template-engine/src";
import { canvasFixedNote, canvasHandles, canvasMovable, dragLayer, layerEditText, nearestSnap, resizeLayer, snapTargets } from "../apps/web/src/lib/layer-canvas";

const SIZE = { width: 1080, height: 1920 };
const doc = (layers: ReturnType<typeof makeLayer>[]): LayerDoc => ({ version: 1, format: "9:16", background: "#000000", layers });
/** A reel: the video fills the frame, a logo on top, and a glass card with a title and a source on it. */
const sheet = () => doc([
  makeLayer("video", { x: 0, y: 0, w: 1080, h: 1920 }, "v"),
  makeLayer("logo", { x: 400, y: 200, w: 280, h: 60 }, "logo"),
  makeLayer("glass", { group: "Kartu", x: 90, y: 1100, w: 900, h: 400 }, "g"),
  makeLayer("text", { group: "Kartu", bind: "title", x: 130, y: 1150, w: 820, h: 200, size: 64, color: "#FFFFFF" }, "title"),
  makeLayer("text", { group: "Kartu", bind: "source", x: 130, y: 1400, w: 820, h: 60, size: 28 }, "src"),
]);
/** A reel with the video in a box of its own and a card under it. */
const boxed = () => doc([
  makeLayer("rect", { x: 0, y: 0, w: 1080, h: 1920, fill: "#101010" }, "bg"),
  makeLayer("video", { x: 126, y: 300, w: 828, h: 466, radius: 40 }, "v"),
  makeLayer("glass", { group: "Kartu", x: 76, y: 820, w: 928, h: 500 }, "g"),
  makeLayer("text", { group: "Kartu", bind: "title", x: 126, y: 860, w: 828, h: 200 }, "title"),
]);
const at = (d: LayerDoc, id: string) => d.layers.find((l) => l.id === id)!;

describe("the canvas of a builder design: what can be grabbed", () => {
  test("a layer that fills the frame, a hidden or a locked one cannot be moved; the others can", () => {
    const d = sheet();
    expect(canvasMovable(at(d, "v"), SIZE)).toBe(false);
    expect(canvasMovable(at(d, "logo"), SIZE)).toBe(true);
    expect(canvasMovable(at(d, "title"), SIZE)).toBe(true);
    expect(canvasMovable({ ...at(d, "logo"), locked: true }, SIZE)).toBe(false);
    expect(canvasMovable({ ...at(d, "logo"), hidden: true }, SIZE)).toBe(false);
  });

  test("a boxed video or photo gets the height handle, a text the two width handles, other things the corner", () => {
    expect(canvasHandles(at(boxed(), "v"), SIZE)).toEqual(["s"]);
    expect(canvasHandles(at(sheet(), "title"), SIZE)).toEqual(["w", "e"]);
    expect(canvasHandles(at(sheet(), "g"), SIZE)).toEqual(["se"]);
    expect(canvasHandles(at(sheet(), "logo"), SIZE)).toEqual(["se"]);
    // The full-frame video has none.
    expect(canvasHandles(at(sheet(), "v"), SIZE)).toEqual([]);
  });
});

describe("the canvas of a builder design: snapping", () => {
  test("targets are the frame's edges and middle and the other layers' edges and middles", () => {
    const { xs, ys } = snapTargets(sheet().layers, ["logo"], SIZE);
    expect(xs).toEqual(expect.arrayContaining([0, 540, 1080, 90, 990]));
    expect(ys).toEqual(expect.arrayContaining([0, 960, 1920, 1100, 1500]));
    // The moved layer's own edges are not targets.
    expect(xs).not.toContain(400);
  });

  test("the nearest target within reach wins; nothing in reach is no snap", () => {
    expect(nearestSnap([100, 300], [108, 500], 10)).toEqual({ d: 8, t: 108 });
    expect(nearestSnap([100, 300], [108, 303], 10)).toEqual({ d: 3, t: 303 });
    expect(nearestSnap([100], [200], 10)).toBeNull();
  });
});

describe("the canvas of a builder design: dragging", () => {
  test("a layer moves by what the pointer moved", () => {
    const next = dragLayer(sheet(), "", "logo", 37, -50, { threshold: 0 });
    expect(at(next.doc, "logo")).toMatchObject({ x: 437, y: 150 });
    expect(next.guides).toEqual([]);
  });

  test("near the middle of the frame it snaps there and says which line", () => {
    // The logo is centred at x 540 already; 6 px off snaps back.
    const next = dragLayer(sheet(), "", "logo", 6, 0, { threshold: 10 });
    expect(at(next.doc, "logo").x).toBe(400);
    expect(next.guides).toContainEqual({ axis: "x", v: 540 });
  });

  test("a glass card takes what sits on it along, unless it is untied", () => {
    const tied = dragLayer(sheet(), "", "g", 0, -200, { threshold: 0 });
    expect(at(tied.doc, "g").y).toBe(900);
    expect(at(tied.doc, "title").y).toBe(950);
    expect(at(tied.doc, "src").y).toBe(1200);
    const alone = dragLayer(sheet(), "", "g", 0, -200, { threshold: 0, alone: true });
    expect(at(alone.doc, "g").y).toBe(900);
    expect(at(alone.doc, "title").y).toBe(1150);
  });

  test("the only thing on a glass capsule takes its capsule along (the logo in its pill), dragged or scaled", () => {
    const d = doc([
      makeLayer("video", { x: 0, y: 0, w: 1080, h: 1920 }, "v"),
      makeLayer("glass", { group: "Logo", x: 370, y: 210, w: 340, h: 96 }, "cap"),
      makeLayer("logo", { group: "Logo", x: 400, y: 236, w: 280, h: 44 }, "l"),
    ]);
    const moved = dragLayer(d, "", "l", 0, 90, { threshold: 0 }).doc;
    expect(at(moved, "l").y).toBe(326);
    expect(at(moved, "cap").y).toBe(300);
    const scaled = resizeLayer(d, "", "l", "se", 28, 0);
    expect(at(scaled, "l").w).toBe(336);
    expect(at(scaled, "cap").w).toBe(408);
  });

  test("a text moves alone", () => {
    const next = dragLayer(sheet(), "", "title", 20, 30, { threshold: 0 });
    expect(at(next.doc, "title")).toMatchObject({ x: 150, y: 1180 });
    expect(at(next.doc, "g")).toMatchObject({ x: 90, y: 1100 });
  });

  test("its middle never leaves the frame", () => {
    const far = dragLayer(sheet(), "", "logo", 5000, -5000, { threshold: 0 });
    expect(at(far.doc, "logo")).toMatchObject({ x: 1080 - 140, y: -30 });
  });

  test("a layer that cannot be moved stays", () => {
    const d = sheet();
    expect(dragLayer(d, "", "v", 50, 50, { threshold: 0 }).doc).toBe(d);
  });
});

describe("the canvas of a builder design: handles", () => {
  test("the height handle of a boxed video is Tinggi: the card under it follows", () => {
    const next = resizeLayer(boxed(), "", "v", "s", 0, 100);
    expect(at(next, "v")).toMatchObject({ w: 828, h: 566 });
    expect(at(next, "g").y).toBe(920);
    expect(at(next, "title").y).toBe(960);
  });

  test("the corner scales a thing around its top middle, with what sits on a glass card", () => {
    const next = resizeLayer(sheet(), "", "g", "se", 45, 0);
    // 900 → 990 wide (45 px on each side), the top edge stays.
    expect(at(next, "g")).toMatchObject({ x: 45, y: 1100, w: 990 });
    expect(at(next, "title").w).toBeGreaterThan(820);
  });

  test("the corner stops at a third and at three times the size", () => {
    expect(at(resizeLayer(sheet(), "", "logo", "se", -5000, 0), "logo").w).toBe(Math.round(280 / 3));
    expect(at(resizeLayer(sheet(), "", "logo", "se", 5000, 0), "logo").w).toBe(840);
  });

  test("a text's side handles change its width only, never under 80 px", () => {
    expect(at(resizeLayer(sheet(), "", "title", "e", -120, 0), "title")).toMatchObject({ x: 130, w: 700, h: 200 });
    expect(at(resizeLayer(sheet(), "", "title", "w", 120, 0), "title")).toMatchObject({ x: 250, w: 700 });
    expect(at(resizeLayer(sheet(), "", "title", "w", 5000, 0), "title")).toMatchObject({ x: 870, w: 80 });
  });
});

describe("the canvas of a builder design: the text behind a layer", () => {
  test("a bound text reads the content's field; a text of the design reads its own", () => {
    const config = { headline: "Judul konten", category: "Anime", source: "© Studio", subtitle: "Ringkasan", extra1: "Teks tambahan" };
    expect(layerEditText(makeLayer("text", { bind: "title" }), config)).toBe("Judul konten");
    expect(layerEditText(makeLayer("badge", { bind: "badge" }), config)).toBe("Anime");
    expect(layerEditText(makeLayer("text", { bind: "source" }), config)).toBe("© Studio");
    expect(layerEditText(makeLayer("text", { bind: "subtitle" }), config)).toBe("Ringkasan");
    expect(layerEditText(makeLayer("text", { bind: "extra1" as any, text: "Bawaan" }), config)).toBe("Teks tambahan");
    expect(layerEditText(makeLayer("text", { bind: "extra2" as any, text: "Bawaan" }), config)).toBe("Bawaan");
    expect(layerEditText(makeLayer("text", { text: "Teks desain" }), config)).toBe("Teks desain");
  });
});

describe("the canvas of a builder design: the small bar over the selected element", () => {
  const tools = async () => await import("../apps/web/src/lib/layer-canvas");

  test("a text gets size, colour, alignment, typing and hide; a category the same without alignment", async () => {
    const { canvasTools } = await tools();
    expect(canvasTools(at(sheet(), "title"), SIZE)).toEqual(["smaller", "bigger", "color", "align", "type", "hide"]);
    expect(canvasTools(makeLayer("badge", { x: 100, y: 100, w: 300, h: 80 }), SIZE)).toEqual(["smaller", "bigger", "type", "hide"]);
  });

  test("a glass card gets light, dark and hide; a logo, a footer and a boxed photo only hide", async () => {
    const { canvasTools } = await tools();
    expect(canvasTools(at(sheet(), "g"), SIZE)).toEqual(["light", "dark", "hide"]);
    expect(canvasTools(at(sheet(), "logo"), SIZE)).toEqual(["hide"]);
    expect(canvasTools(makeLayer("image", { x: 100, y: 100, w: 400, h: 300 }), SIZE)).toEqual(["hide"]);
  });

  test("the video, and anything that fills the frame, gets no bar", async () => {
    const { canvasTools } = await tools();
    expect(canvasTools(at(boxed(), "v"), SIZE)).toEqual([]);
    expect(canvasTools(at(sheet(), "v"), SIZE)).toEqual([]);
  });

  test("the tools change the layer the way the panel does", async () => {
    const { canvasToolPatch } = await tools();
    const title = makeLayer("text", { size: 64, align: "left", color: "#FFFFFF" });
    expect(canvasToolPatch(title, "bigger")).toEqual({ size: 68 });
    expect(canvasToolPatch(title, "smaller")).toEqual({ size: 60 });
    expect(canvasToolPatch({ ...title, size: 14 }, "smaller")).toEqual({ size: 12 });
    expect(canvasToolPatch({ ...title, size: 398 }, "bigger")).toEqual({ size: 400 });
    expect(canvasToolPatch(title, "align")).toEqual({ align: "center" });
    expect(canvasToolPatch({ ...title, align: "center" }, "align")).toEqual({ align: "right" });
    expect(canvasToolPatch({ ...title, align: "right" }, "align")).toEqual({ align: "left" });
    expect(canvasToolPatch(title, "color", "#171717")).toEqual({ color: "#171717" });
    expect(canvasToolPatch(title, "hide")).toEqual({ hidden: true });
    const pane = makeLayer("glass", { fill: "#FFFFFF", tint: 0.2 });
    expect(canvasToolPatch(pane, "dark")).toEqual({ fill: "#101014", tint: 0.6 });
    expect(canvasToolPatch({ ...pane, fill: "#101014", tint: 0.8 }, "light")).toEqual({ fill: "#FFFFFF", tint: 0.3 });
    // "type" changes nothing in the design: it opens typing in place.
    expect(canvasToolPatch(title, "type")).toEqual({});
  });
});

describe("the canvas of a builder design: where the small bar sits", () => {
  test("for a text on a card it sits above the card, so it never covers what else is on the card", async () => {
    const { canvasBarPlace } = await import("../apps/web/src/lib/layer-canvas");
    const d = sheet();
    // The card starts at y 1100; the title at 1150.
    expect(canvasBarPlace(d, "", at(d, "title"), SIZE)).toEqual({ left: 540, top: 1100 - 162 });
    expect(canvasBarPlace(d, "", at(d, "src"), SIZE)).toEqual({ left: 540, top: 1100 - 162 });
  });

  test("with no room above it goes under the card", async () => {
    const { canvasBarPlace } = await import("../apps/web/src/lib/layer-canvas");
    const d = doc([
      makeLayer("glass", { group: "Kartu", x: 90, y: 60, w: 900, h: 400 }, "g"),
      makeLayer("text", { group: "Kartu", bind: "title", x: 130, y: 100, w: 820, h: 200 }, "title"),
    ]);
    expect(canvasBarPlace(d, "", at(d, "title"), SIZE)).toEqual({ left: 540, top: 460 + 66 });
  });

  test("an element on its own gets it above itself, kept inside the frame's width", async () => {
    const { canvasBarPlace } = await import("../apps/web/src/lib/layer-canvas");
    const d = doc([makeLayer("text", { x: 20, y: 900, w: 200, h: 80 }, "t")]);
    expect(canvasBarPlace(d, "", at(d, "t"), SIZE)).toEqual({ left: 300, top: 900 - 162 });
  });
});

describe("the layer list of a builder design", () => {
  const two = (): LayerDoc => ({ ...sheet(), pages: [{ id: "p2", name: "Isi", background: "#000000", layers: [makeLayer("text", { x: 10, y: 10, w: 100, h: 40 }, "a"), makeLayer("text", { x: 10, y: 60, w: 100, h: 40 }, "b")] }] });

  test("it lists the page's layers from the top one down", async () => {
    const { layerOrderList } = await import("../apps/web/src/lib/layer-canvas");
    expect(layerOrderList(sheet(), "").map((l) => l.id)).toEqual(["src", "title", "g", "logo", "v"]);
    expect(layerOrderList(two(), "p2").map((l) => l.id)).toEqual(["b", "a"]);
  });

  test("forward swaps a layer with the one above it, backward with the one below; the ends stay", async () => {
    const { layerOrderList, moveLayerOrder } = await import("../apps/web/src/lib/layer-canvas");
    const d = sheet();
    expect(layerOrderList(moveLayerOrder(d, "", "logo", 1), "").map((l) => l.id)).toEqual(["src", "title", "logo", "g", "v"]);
    expect(layerOrderList(moveLayerOrder(d, "", "logo", -1), "").map((l) => l.id)).toEqual(["src", "title", "g", "v", "logo"]);
    expect(moveLayerOrder(d, "", "src", 1)).toBe(d);
    expect(moveLayerOrder(d, "", "v", -1)).toBe(d);
    expect(moveLayerOrder(d, "", "missing", 1)).toBe(d);
  });

  test("it changes the page asked for and leaves the others", async () => {
    const { layerOrderList, moveLayerOrder } = await import("../apps/web/src/lib/layer-canvas");
    const next = moveLayerOrder(two(), "p2", "a", 1);
    expect(layerOrderList(next, "p2").map((l) => l.id)).toEqual(["a", "b"]);
    expect(layerOrderList(next, "").map((l) => l.id)).toEqual(["src", "title", "g", "logo", "v"]);
  });

  test("a locked layer cannot be dragged on the canvas", () => {
    const d = sheet();
    const locked = { ...d, layers: d.layers.map((l) => (l.id === "logo" ? { ...l, locked: true } : l)) };
    expect(dragLayer(locked, "", "logo", 40, 40, { threshold: 0 }).doc).toBe(locked);
    expect(canvasHandles(at(locked, "logo"), SIZE)).toEqual([]);
  });
});

describe("the canvas of a builder design: why an element stays where it is", () => {
  test("a locked layer points at the layer list", () => {
    const d = sheet();
    const locked = { ...at(d, "logo"), locked: true };
    expect(canvasFixedNote(locked, SIZE)).toBe("Logo dikunci. Buka kuncinya di Urutan lapisan untuk menggesernya.");
  });
  test("a layer that fills the frame says so", () => {
    expect(canvasFixedNote(at(sheet(), "v"), SIZE)).toBe("Video mengisi seluruh bingkai, jadi tidak bisa digeser.");
  });
  test("a layer that can move has no note", () => {
    expect(canvasFixedNote(at(sheet(), "logo"), SIZE)).toBe("");
  });
});
