import { describe, expect, test } from "bun:test";
import {
  DESIGN_PRESETS, GLASS_FORMATS, acceptOwnLayerDoc, layerGroups, makeLayer, moveLayerGroup, normalizeLayerDoc, patchLayerGroup, scaleLayerGroup, type LayerDoc,
} from "../packages/template-engine/src";

const doc = (layers: ReturnType<typeof makeLayer>[], format: LayerDoc["format"] = "4:5"): LayerDoc => ({ version: 1, format, background: "#000000", layers });
const card = () => doc([
  makeLayer("image", { x: 0, y: 0, w: 1080, h: 1350 }, "bg"),
  makeLayer("glass", { name: "Kartu kaca", group: "Kartu", x: 56, y: 846, w: 968, h: 440 }, "g"),
  makeLayer("badge", { group: "Kartu", x: 112, y: 898, w: 856, h: 68 }, "b"),
  makeLayer("text", { bind: "title", group: "Kartu", x: 112, y: 992, w: 856, h: 200, size: 62, radius: 8, pad: 10 }, "t"),
  makeLayer("text", { bind: "source", group: "Kartu", x: 112, y: 1204, w: 540, h: 40, size: 28 }, "s"),
  makeLayer("logo", { group: "Logo", x: 400, y: 90, w: 280, h: 44 }, "l"),
]);

describe("parts of a design (groups)", () => {
  test("a layer's group survives the document check", () => {
    const parsed = normalizeLayerDoc(card());
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.doc.layers.map((l) => l.group)).toEqual(["", "Kartu", "Kartu", "Kartu", "Kartu", "Logo"]);
  });
  test("named groups are listed in layer order with what they hold; the full-canvas picture is no part", () => {
    const groups = layerGroups(card());
    expect(groups.map((g) => [g.key, g.label, g.ids])).toEqual([["g:Kartu", "Kartu", ["g", "b", "t", "s"]], ["g:Logo", "Logo", ["l"]]]);
    expect(groups[0]).toMatchObject({ glass: ["g"], mainText: "t", badge: "b", hasVideo: false, box: { x: 56, y: 846, w: 968, h: 440 } });
  });
  test("a design without named groups still has parts: each glass pane with what sits on it, and each loose text or picture", () => {
    const plain = doc([
      makeLayer("image", { x: 0, y: 0, w: 1080, h: 1350 }, "bg"),
      makeLayer("glass", { name: "Lembar", x: 56, y: 846, w: 968, h: 440 }, "g"),
      makeLayer("text", { bind: "title", x: 112, y: 992, w: 856, h: 200 }, "t"),
      makeLayer("rect", { name: "Hiasan", x: 0, y: 0, w: 300, h: 20 }, "r"),
      makeLayer("logo", { x: 400, y: 90, w: 280, h: 44 }, "l"),
    ]);
    expect(layerGroups(plain).map((g) => [g.key, g.label, g.ids])).toEqual([["a:g", "Lembar", ["g", "t"]], ["a:l", "Logo", ["l"]]]);
  });
  test("every ready design has named parts, and its title belongs to one", () => {
    for (const preset of DESIGN_PRESETS) for (const { format } of GLASS_FORMATS) {
      const made = preset.make(format);
      const groups = layerGroups(made);
      const where = `${preset.id} ${format}`;
      // Kartu is one piece; every other design has at least two parts.
      expect([where, groups.length >= (preset.id === "kartu" ? 1 : 2)]).toEqual([where, true]);
      expect([where, groups.every((g) => g.key.startsWith("g:"))]).toEqual([where, true]);
      const title = made.layers.find((l) => l.type === "text" && l.bind === "title")!;
      expect([where, groups.some((g) => g.ids.includes(title.id))]).toEqual([where, true]);
    }
  });
});

describe("changing a part", () => {
  test("moving a part moves all of its layers and nothing else", () => {
    const moved = moveLayerGroup(card(), "", "g:Kartu", -20, 120);
    expect(moved.layers.map((l) => [l.id, l.x, l.y])).toEqual([["bg", 0, 0], ["g", 36, 966], ["b", 92, 1018], ["t", 92, 1112], ["s", 92, 1324], ["l", 400, 90]]);
  });
  test("scaling a part keeps its centre and scales boxes, type and corners together", () => {
    const scaled = scaleLayerGroup(card(), "", "g:Kartu", 0.5);
    const glass = scaled.layers.find((l) => l.id === "g")!, title = scaled.layers.find((l) => l.id === "t")!;
    expect([glass.x, glass.y, glass.w, glass.h, glass.radius]).toEqual([298, 956, 484, 220, 32]);
    expect([title.size, title.pad, title.w]).toEqual([31, 5, 428]);
    expect(scaled.layers.find((l) => l.id === "l")!.w).toBe(280);
  });
  test("a patch reaches only the layers it names, inside the part", () => {
    const next = patchLayerGroup(card(), "", "g:Kartu", ["t", "l"], { font: "bangers", color: "#FF0000" });
    expect(next.layers.find((l) => l.id === "t")).toMatchObject({ font: "bangers", color: "#FF0000" });
    expect(next.layers.find((l) => l.id === "l")!.color).toBe("#000000");
  });
  test("the original document is never changed", () => {
    const original = card(), before = JSON.stringify(original);
    moveLayerGroup(original, "", "g:Kartu", 10, 10); scaleLayerGroup(original, "", "g:Kartu", 1.2); patchLayerGroup(original, "", "g:Kartu", ["g"], { blur: 10 });
    expect(JSON.stringify(original)).toBe(before);
  });
});

describe("a content's own copy of a design", () => {
  test("a changed copy is accepted, cleaned like any document", () => {
    const next = moveLayerGroup(card(), "", "g:Kartu", 0, 40);
    const result = acceptOwnLayerDoc(card(), { ...next, junk: true });
    if ("error" in result) throw new Error(result.error);
    expect(result.doc.layers.find((l) => l.id === "g")!.y).toBe(886);
    expect("junk" in result.doc).toBe(false);
  });
  test("the canvas cannot change, and a broken document is refused", () => {
    expect(acceptOwnLayerDoc(card(), { ...card(), format: "9:16" })).toEqual({ error: "Ukuran kanvas desain tidak bisa diubah dari sini." });
    expect("error" in acceptOwnLayerDoc(card(), { layers: "x" })).toBe(true);
  });
  test("a reel keeps its one video layer", () => {
    const reel = doc([makeLayer("video", { x: 0, y: 0, w: 1080, h: 1920 }, "v"), makeLayer("text", { bind: "title" }, "t")], "9:16");
    expect(acceptOwnLayerDoc(reel, { ...reel, layers: reel.layers.filter((l) => l.type !== "video") })).toEqual({ error: "Layer Video tidak boleh dihapus dari desain Reels." });
  });
});
