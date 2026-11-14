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

describe("one element at a time (what a click in the preview opens)", () => {
  const kutipan = () => doc([
    makeLayer("backdrop", { x: 0, y: 0, w: 1080, h: 1920 }, "wall"),
    makeLayer("glass", { name: "Kartu kaca", group: "Kartu", x: 76, y: 360, w: 928, h: 1120 }, "g"),
    makeLayer("video", { name: "Video", group: "Kartu", x: 126, y: 410, w: 828, h: 466, radius: 44 }, "v"),
    makeLayer("text", { name: "Tanda kutip", text: "“", group: "Kartu", x: 126, y: 960, w: 160, h: 96, size: 190 }, "q"),
    makeLayer("text", { bind: "title", group: "Kartu", x: 126, y: 1056, w: 828, h: 268, size: 70 }, "t"),
    makeLayer("rect", { name: "Hiasan", x: 0, y: 0, w: 200, h: 10 }, "r"),
  ], "9:16");
  test("each kind of layer belongs to the panel its click opens: a glass pane is Kartu, a free text is Teks lain", async () => {
    const { layerPreviewTask, layersOfTask } = await import("../packages/template-engine/src");
    const d = kutipan();
    expect(d.layers.map((l) => layerPreviewTask(l))).toEqual(["media", "kartu", "media", "teks", "judul", ""]);
    expect(layersOfTask(d, "", "kartu").map((l) => l.id)).toEqual(["g"]);
    expect(layersOfTask(d, "", "media").map((l) => l.id)).toEqual(["wall", "v"]);
    expect(layersOfTask(d, "", "teks").map((l) => l.id)).toEqual(["q"]);
  });
  test("a layer scales around its own centre, alone: the video grows to 150% and the card stays", async () => {
    const { scaleLayers } = await import("../packages/template-engine/src");
    const next = scaleLayers(kutipan(), "", ["v"], 1.5);
    const video = next.layers.find((l) => l.id === "v")!, card = next.layers.find((l) => l.id === "g")!;
    expect([video.x, video.y, video.w, video.h, video.radius]).toEqual([-81, 294, 1242, 699, 66]);
    expect([card.x, card.y, card.w, card.h]).toEqual([76, 360, 928, 1120]);
  });
  test("moving layers moves just those", async () => {
    const { moveLayers } = await import("../packages/template-engine/src");
    const next = moveLayers(kutipan(), "", ["v"], 0, 40);
    expect(next.layers.map((l) => l.y)).toEqual([0, 360, 450, 960, 1056, 0]);
  });
  test("a pane's part is the pane with what sits on it, for moving the card with its content", async () => {
    const { partOfLayer } = await import("../packages/template-engine/src");
    expect(partOfLayer(kutipan(), "", "g")).toEqual(["g", "v", "q", "t"]);
    expect(partOfLayer(kutipan(), "", "r")).toEqual(["r"]);
  });
  test("in the editor's preview every layer names itself, also the stand-ins under a reel's video", () => {
    const { renderLayersHtml } = require("../packages/template-engine/src");
    const over = renderLayersHtml({ doc: kutipan(), part: "over", hitTargets: true, content: { title: "Judul" }, images: {} });
    // The card sits under the video: its stand-in carries its id and opens Kartu.
    expect(over).toMatch(/<div class="ly" data-layer="g" data-preview-task="kartu"/);
    expect(over).toMatch(/<div class="ly" data-layer="v" data-preview-task="media"/);
    expect(over).toMatch(/data-layer="t" data-preview-task="judul"/);
  });
});

describe("sizes grow downward, and a summary can be switched off", () => {
  const one = () => doc([makeLayer("video", { x: 126, y: 410, w: 828, h: 466, radius: 44 }, "v"), makeLayer("glass", { x: 76, y: 360, w: 928, h: 1120 }, "g")], "9:16");
  test("with the top anchored, a layer keeps its top edge and its middle: it grows down and to both sides", async () => {
    const { scaleLayers } = await import("../packages/template-engine/src");
    const video = scaleLayers(one(), "", ["v"], 1.5, "top").layers.find((l) => l.id === "v")!;
    expect([video.x, video.y, video.w, video.h]).toEqual([-81, 410, 1242, 699]);
    const smaller = scaleLayers(one(), "", ["v"], 0.5, "top").layers.find((l) => l.id === "v")!;
    expect([smaller.x, smaller.y, smaller.w, smaller.h]).toEqual([333, 410, 414, 233]);
  });
  test("several layers scaled together keep the top of the area they cover", async () => {
    const { scaleLayers } = await import("../packages/template-engine/src");
    const next = scaleLayers(one(), "", ["v", "g"], 1.2, "top");
    const glass = next.layers.find((l) => l.id === "g")!, video = next.layers.find((l) => l.id === "v")!;
    expect([glass.y, glass.h]).toEqual([360, 1344]);
    // 50 px under the card's top before, 60 px after.
    expect(video.y).toBe(420);
  });
  test("a reel's summary is left out of the design when 'Tampilkan rangkuman' is off", async () => {
    const { layersReelContent } = await import("../apps/video-renderer/src/layers-reel");
    expect(layersReelContent({ subtitle: "Ringkasan", showSubtitle: true }).subtitle).toBe("Ringkasan");
    expect(layersReelContent({ subtitle: "Ringkasan" }).subtitle).toBe("Ringkasan");
    expect(layersReelContent({ subtitle: "Ringkasan", showSubtitle: false }).subtitle).toBe("");
  });
});

describe("a picture or video made taller: its sides stay, what is below follows", () => {
  const quote = (extra: ReturnType<typeof makeLayer>[] = []) => doc([
    makeLayer("backdrop", { x: 0, y: 0, w: 1080, h: 1920 }, "wall"),
    makeLayer("glass", { group: "Kartu", x: 76, y: 360, w: 928, h: 1120 }, "g"),
    makeLayer("video", { group: "Kartu", x: 126, y: 410, w: 828, h: 466, radius: 44 }, "v"),
    makeLayer("text", { group: "Kartu", text: "“", x: 126, y: 910, w: 160, h: 96, size: 190 }, "q"),
    makeLayer("text", { group: "Kartu", bind: "title", x: 126, y: 1006, w: 828, h: 318, size: 70 }, "t"),
    makeLayer("text", { group: "Kartu", bind: "source", x: 126, y: 1354, w: 828, h: 44, size: 34 }, "s"),
    makeLayer("glass", { group: "Logo", x: 370, y: 210, w: 340, h: 96 }, "cap"),
    makeLayer("logo", { group: "Logo", x: 400, y: 236, w: 280, h: 44 }, "l"),
    ...extra,
  ], "9:16");
  const box = (d: LayerDoc, id: string) => { const l = d.layers.find((item) => item.id === id)!; return [l.x, l.y, l.w, l.h]; };

  test("the video grows downward only: same sides, same top, same corners and type sizes", async () => {
    const { stretchLayer } = await import("../packages/template-engine/src");
    const next = stretchLayer(quote(), "", "v", 699);
    expect(box(next, "v")).toEqual([126, 410, 828, 699]);
    expect(next.layers.find((l) => l.id === "v")!.radius).toBe(44);
    expect(next.layers.find((l) => l.id === "t")!.size).toBe(70);
  });
  test("the texts under it move down by what it grew, and the card it sits on grows by the same", async () => {
    const { stretchLayer } = await import("../packages/template-engine/src");
    const next = stretchLayer(quote(), "", "v", 699);
    expect(box(next, "q")).toEqual([126, 1143, 160, 96]);
    expect(box(next, "t")).toEqual([126, 1239, 828, 318]);
    expect(box(next, "s")).toEqual([126, 1587, 828, 44]);
    expect(box(next, "g")).toEqual([76, 360, 928, 1353]);
  });
  test("what is above it and what covers the canvas stay where they are", async () => {
    const { stretchLayer } = await import("../packages/template-engine/src");
    const next = stretchLayer(quote(), "", "v", 699);
    expect(box(next, "cap")).toEqual([370, 210, 340, 96]);
    expect(box(next, "l")).toEqual([400, 236, 280, 44]);
    expect(box(next, "wall")).toEqual([0, 0, 1080, 1920]);
  });
  test("made shorter, everything under it comes up and the card shrinks", async () => {
    const { stretchLayer } = await import("../packages/template-engine/src");
    const next = stretchLayer(quote(), "", "v", 233);
    expect(box(next, "v")).toEqual([126, 410, 828, 233]);
    expect(box(next, "t")).toEqual([126, 773, 828, 318]);
    expect(box(next, "g")).toEqual([76, 360, 928, 887]);
  });
  test("a part under the card moves down with the card's lower edge", async () => {
    const { stretchLayer } = await import("../packages/template-engine/src");
    const next = stretchLayer(quote([makeLayer("text", { group: "Bawah", text: "Catatan", x: 126, y: 1520, w: 828, h: 60 }, "note")]), "", "v", 566);
    expect(box(next, "note")).toEqual([126, 1620, 828, 60]);
  });
  test("what lies on the video keeps its place against the nearer edge: low on it moves down, high on it stays", async () => {
    const { stretchLayer } = await import("../packages/template-engine/src");
    const next = stretchLayer(quote([
      makeLayer("badge", { group: "Kartu", x: 150, y: 430, w: 200, h: 60 }, "high"),
      makeLayer("badge", { group: "Kartu", x: 150, y: 796, w: 200, h: 60 }, "low"),
    ]), "", "v", 566);
    expect(box(next, "high")).toEqual([150, 430, 200, 60]);
    expect(box(next, "low")).toEqual([150, 896, 200, 60]);
  });
  test("nothing is pushed out of the frame: it grows only as far as there is room below", async () => {
    const { layerStretchRoom, stretchLayer } = await import("../packages/template-engine/src");
    const tight = quote([makeLayer("footer", { group: "Bawah", x: 0, y: 1800, w: 1080, h: 60 }, "f")]);
    expect(layerStretchRoom(quote(), "", "v")).toBe(440);
    expect(layerStretchRoom(tight, "", "v")).toBe(60);
    const next = stretchLayer(tight, "", "v", 699);
    expect(box(next, "v")).toEqual([126, 410, 828, 526]);
    expect(box(next, "f")).toEqual([0, 1860, 1080, 60]);
    expect(box(next, "g")).toEqual([76, 360, 928, 1180]);
  });
  test("a card beside it is left alone", async () => {
    const { stretchLayer } = await import("../packages/template-engine/src");
    const two = doc([
      makeLayer("glass", { group: "Kiri", x: 56, y: 300, w: 471, h: 700 }, "lg"),
      makeLayer("image", { group: "Kiri", x: 86, y: 330, w: 411, h: 300 }, "lp"),
      makeLayer("text", { group: "Kiri", text: "Kiri", x: 86, y: 660, w: 411, h: 300 }, "lt"),
      makeLayer("glass", { group: "Kanan", x: 553, y: 300, w: 471, h: 700 }, "rg"),
      makeLayer("image", { group: "Kanan", bind: "secondaryImage", x: 583, y: 330, w: 411, h: 300 }, "rp"),
      makeLayer("text", { group: "Kanan", text: "Kanan", x: 583, y: 660, w: 411, h: 300 }, "rt"),
    ]);
    const next = stretchLayer(two, "", "lp", 400);
    expect(box(next, "lg")).toEqual([56, 300, 471, 800]);
    expect(box(next, "lt")).toEqual([86, 760, 411, 300]);
    expect(box(next, "rg")).toEqual([553, 300, 471, 700]);
    expect(box(next, "rp")).toEqual([583, 330, 411, 300]);
    expect(box(next, "rt")).toEqual([583, 660, 411, 300]);
  });
  test("a shadow or frame set a little off the picture grows with it instead of sliding away", async () => {
    const { stretchLayer } = await import("../packages/template-engine/src");
    const panel = doc([
      makeLayer("rect", { group: "Panel", name: "Bayangan", x: 78, y: 308, w: 960, h: 740 }, "shadow"),
      makeLayer("video", { group: "Panel", x: 60, y: 290, w: 960, h: 740 }, "v"),
      makeLayer("rect", { group: "Panel", name: "Garis", x: 60, y: 290, w: 960, h: 740 }, "line"),
    ], "9:16");
    const next = stretchLayer(panel, "", "v", 840);
    expect(box(next, "shadow")).toEqual([78, 308, 960, 840]);
    expect(box(next, "line")).toEqual([60, 290, 960, 840]);
  });
  test("another part that lies low on the video moves down as a whole, never split", async () => {
    const { stretchLayer } = await import("../packages/template-engine/src");
    const player = doc([
      makeLayer("video", { group: "Sampul", x: 90, y: 340, w: 900, h: 900 }, "v"),
      makeLayer("glass", { group: "Pemutar", x: 56, y: 1150, w: 968, h: 330 }, "bar"),
      makeLayer("text", { group: "Pemutar", bind: "title", x: 108, y: 1184, w: 864, h: 112 }, "t"),
      makeLayer("text", { group: "Pemutar", bind: "subtitle", x: 108, y: 1300, w: 864, h: 40 }, "s"),
      makeLayer("logo", { group: "Logo", x: 400, y: 236, w: 280, h: 44 }, "l"),
    ], "9:16");
    const next = stretchLayer(player, "", "v", 1000);
    expect([box(next, "bar")[1], box(next, "t")[1], box(next, "s")[1]]).toEqual([1250, 1284, 1400]);
    expect(box(next, "bar")[3]).toBe(330);
    expect(box(next, "l")).toEqual([400, 236, 280, 44]);
  });
  test("a design without named parts behaves the same: the pane under the video is found by position", async () => {
    const { stretchLayer } = await import("../packages/template-engine/src");
    const plain = doc([
      makeLayer("glass", { x: 76, y: 360, w: 928, h: 1120 }, "g"),
      makeLayer("video", { x: 126, y: 410, w: 828, h: 466 }, "v"),
      makeLayer("text", { bind: "title", x: 126, y: 1006, w: 828, h: 318 }, "t"),
    ], "9:16");
    const next = stretchLayer(plain, "", "v", 566);
    expect(box(next, "g")).toEqual([76, 360, 928, 1220]);
    expect(box(next, "t")).toEqual([126, 1106, 828, 318]);
  });
  test("the original document is never changed, and an unknown layer changes nothing", async () => {
    const { stretchLayer } = await import("../packages/template-engine/src");
    const original = quote(), before = JSON.stringify(original);
    stretchLayer(original, "", "v", 699);
    expect(JSON.stringify(original)).toBe(before);
    expect(stretchLayer(original, "", "nope", 699)).toBe(original);
  });
});
