import { describe, expect, test } from "bun:test";
import {
  layersReelCard, layersReelCardWindow, layersReelFilter, makeLayer, renderLayersHtml, type LayerDoc,
} from "../packages/template-engine/src";

const doc = (layers: ReturnType<typeof makeLayer>[]): LayerDoc => ({ version: 1, format: "9:16", background: "#000000", layers });
/** Kaca · Lembar: the video fills the frame; a logo capsule and a sheet of glass with the texts float on it. */
const sheet = () => doc([
  makeLayer("video", { x: 0, y: 0, w: 1080, h: 1920 }, "v"),
  makeLayer("glass", { group: "Logo", name: "Kapsul logo", x: 370, y: 210, w: 340, h: 96, blur: 26 }, "cap"),
  makeLayer("logo", { group: "Logo", x: 400, y: 236, w: 280, h: 44 }, "l"),
  makeLayer("glass", { group: "Kartu", name: "Lembar kaca", x: 56, y: 1020, w: 968, h: 460, blur: 40 }, "g"),
  makeLayer("badge", { group: "Kartu", x: 112, y: 1072, w: 856, h: 68 }, "b"),
  makeLayer("text", { group: "Kartu", bind: "title", x: 112, y: 1166, w: 856, h: 218 }, "t"),
  makeLayer("text", { group: "Kartu", bind: "source", x: 112, y: 1398, w: 540, h: 40 }, "s"),
]);
/** Kaca · Kutipan: the card lies under the video, which sits in it. */
const quote = () => doc([
  makeLayer("backdrop", { x: 0, y: 0, w: 1080, h: 1920 }, "wall"),
  makeLayer("glass", { group: "Kartu", x: 76, y: 360, w: 928, h: 1120 }, "g"),
  makeLayer("video", { group: "Kartu", x: 126, y: 410, w: 828, h: 466 }, "v"),
  makeLayer("text", { group: "Kartu", bind: "title", x: 126, y: 1006, w: 828, h: 318 }, "t"),
]);
const content = { title: "JUDULKARTU", badge: "KATEGORIKARTU", source: "SUMBERKARTU" };

describe("the floating card of a builder reel", () => {
  test("it is the part that holds the title, when all of it floats above the video", () => {
    expect(layersReelCard(sheet())).toEqual(["g", "b", "t", "s"]);
  });
  test("a card the video sits in is not a floating card: it has no time of its own", () => {
    expect(layersReelCard(quote())).toEqual([]);
  });
  test("without a title the largest glass part above the video counts; hidden layers never do", () => {
    const d = sheet();
    d.layers = d.layers.map((l) => (l.id === "t" ? { ...l, hidden: true } : l));
    expect(layersReelCard(d)).toEqual(["g", "b", "s"]);
  });
});

describe("when the card shows (Waktu kartu)", () => {
  test("by default it shows for the whole video: no window", () => {
    expect(layersReelCardWindow({}, 20)).toBeNull();
    expect(layersReelCardWindow({ layerCardStart: 0, layerCardDuration: null }, 20)).toBeNull();
    expect(layersReelCardWindow({ layerCardStart: 0, layerCardDuration: 30 }, 20)).toBeNull();
  });
  test("a start and a duration make a window; no duration runs to the end of the video", () => {
    expect(layersReelCardWindow({ layerCardStart: 3, layerCardDuration: 5 }, 20)).toEqual({ start: 3, end: 8 });
    expect(layersReelCardWindow({ layerCardStart: 3, layerCardDuration: null }, 20)).toEqual({ start: 3, end: 20 });
    expect(layersReelCardWindow({ layerCardStart: 0, layerCardDuration: 4.5 }, 20)).toEqual({ start: 0, end: 4.5 });
  });
  test("values that make no sense are read as the default", () => {
    expect(layersReelCardWindow({ layerCardStart: "abc", layerCardDuration: -2 }, 20)).toBeNull();
    expect(layersReelCardWindow({ layerCardStart: -4, layerCardDuration: 5 }, 20)).toEqual({ start: 0, end: 5 });
  });
  test("a start after the end of the video means the card never shows", () => {
    expect(layersReelCardWindow({ layerCardStart: 25, layerCardDuration: 5 }, 20)).toEqual({ start: 20, end: 20 });
  });
});

describe("the card is drawn apart from the rest, so it can come and go", () => {
  const html = (over: Record<string, unknown>) => renderLayersHtml({ doc: sheet(), content, images: {}, part: "over", ...over });
  test("the top layer without the card keeps the logo and loses the card's texts", () => {
    const rest = html({ omit: ["g", "b", "t", "s"] });
    expect(rest).not.toContain("JUDULKARTU");
    expect(rest).not.toContain("KATEGORIKARTU");
    expect(rest).toContain("data-design");
  });
  test("the card alone holds its texts and nothing else", () => {
    const card = html({ only: ["g", "b", "t", "s"] });
    expect(card).toContain("JUDULKARTU");
    expect(card).toContain("SUMBERKARTU");
    expect(html({ only: ["cap", "l"] })).not.toContain("JUDULKARTU");
  });
  test("the glass mask can be made for the card's panes or for the others", () => {
    const boxes = (maskHtml: string) => (maskHtml.match(/class="ly"/g) || []).length;
    expect(boxes(renderLayersHtml({ doc: sheet(), content, images: {}, part: "glass" }))).toBe(2);
    expect(boxes(renderLayersHtml({ doc: sheet(), content, images: {}, part: "glass", only: ["g", "b", "t", "s"] }))).toBe(1);
    expect(boxes(renderLayersHtml({ doc: sheet(), content, images: {}, part: "glass", omit: ["g", "b", "t", "s"] }))).toBe(1);
  });
  test("a card shown dimmed (editor, paused outside its time) keeps its texts at a lower opacity", () => {
    const dimmed = html({ dim: ["g", "b", "t", "s"] });
    expect(dimmed).toContain("JUDULKARTU");
    expect(dimmed).not.toBe(html({}));
  });
});

describe("the video graph with a timed card", () => {
  const card = { ids: ["g", "b", "t", "s"], start: 3, end: 8 };
  test("without a window the graph and its inputs are what they were", () => {
    const plain = layersReelFilter(sheet());
    expect(layersReelFilter(sheet(), {}, null)).toEqual(plain);
    expect(plain).toMatchObject({ mask: false, glassMask: true });
    expect(plain.graph).not.toContain("enable=");
  });
  test("the card's glass and the card's layer are switched on only inside the window", () => {
    const timed = layersReelFilter(sheet(), {}, card);
    expect(timed).toMatchObject({ mask: false, glassMask: true, cardGlassMask: true, cardOver: true });
    expect(timed.graph.match(/enable='gte\(t,3\)\*lt\(t,8\)'/g)?.length).toBe(2);
    // Inputs: 0 media, 1 under, 2 over, 3 glass mask (logo capsule), 4 the card's glass mask, 5 the card's layer.
    expect(timed.graph).toContain("[3:v]");
    expect(timed.graph).toContain("[4:v]");
    expect(timed.graph).toContain("[5:v]overlay=0:0");
    expect(timed.graph.endsWith("[out]")).toBe(true);
  });
  test("when every pane belongs to the card there is no other glass mask", () => {
    const d = sheet();
    d.layers = d.layers.filter((l) => l.id !== "cap");
    const timed = layersReelFilter(d, {}, card);
    expect(timed).toMatchObject({ glassMask: false, cardGlassMask: true, cardOver: true });
    expect(timed.graph).toContain("[3:v]");
    expect(timed.graph).toContain("[4:v]overlay=0:0");
  });
  test("a card that never shows is switched off for the whole video", () => {
    expect(layersReelFilter(sheet(), {}, { ...card, start: 20, end: 20 }).graph).toContain("enable='0'");
  });
  test("a card without glass still comes and goes", () => {
    const d = sheet();
    d.layers = d.layers.filter((l) => l.type !== "glass");
    const timed = layersReelFilter(d, {}, { ids: ["b", "t", "s"], start: 1.5, end: 6 });
    expect(timed).toMatchObject({ glassMask: false, cardGlassMask: false, cardOver: true });
    expect(timed.graph).toContain("[3:v]overlay=0:0:format=yuv420:enable='gte(t,1.5)*lt(t,6)'");
  });
});
