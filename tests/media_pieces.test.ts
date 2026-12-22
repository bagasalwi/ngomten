import { describe, expect, test } from "bun:test";
import {
  dropPiece, keptRange, linesInReel, mediaPieces, movePiece, piecesPatch, sourceSecond, splitPiece, reelSecond, trimPieceEdge, windowInReel,
} from "../packages/template-engine/src/media-pieces";

/**
 * Belah klip (tahap 6): one video used in several pieces, played in list order. Every time stays the
 * source video's; these functions say what is kept and where a moment lands in the reel.
 */
const config = (pieces: Array<[number, number]>) => ({ mediaPieces: pieces.map(([start, end]) => ({ start, end })) });
const pairs = (pieces: Array<{ start: number; end: number }>) => pieces.map((p) => [p.start, p.end]);

describe("which pieces a reel uses", () => {
  test("no list: the plain cut is one piece, the whole video too", () => {
    expect(pairs(mediaPieces({}, 30))).toEqual([[0, 30]]);
    expect(pairs(mediaPieces({ mediaTrimStart: 4, mediaTrimEnd: 9 }, 30))).toEqual([[4, 9]]);
    expect(pairs(mediaPieces({ mediaPieces: null, mediaTrimStart: 4 }, 30))).toEqual([[4, 30]]);
    // The video's length is not known yet.
    expect(mediaPieces(config([[1, 2]]), 0)).toEqual([]);
  });

  test("a list is read in play order, inside the video, never twice the same second", () => {
    expect(pairs(mediaPieces(config([[0, 5], [10, 15]]), 30))).toEqual([[0, 5], [10, 15]]);
    expect(pairs(mediaPieces(config([[10, 15], [0, 5]]), 30))).toEqual([[10, 15], [0, 5]]);
    expect(pairs(mediaPieces(config([[-3, 5], [25, 99]]), 30))).toEqual([[0, 5], [25, 30]]);
    expect(pairs(mediaPieces(config([[0, 6], [4, 9]]), 30))).toEqual([[0, 6], [6, 9]]);
    expect(pairs(mediaPieces(config([[4, 9], [0, 6]]), 30))).toEqual([[4, 9], [0, 4]]);
    // Nothing usable left: the plain cut.
    expect(pairs(mediaPieces(config([[40, 50]]), 30))).toEqual([[0, 30]]);
    expect(pairs(mediaPieces({ mediaPieces: [{ start: "a", end: 3 }, null, { start: 3 }] }, 30))).toEqual([[0, 30]]);
  });

  test("the kept range: its outer bounds, its length, and the pieces only when there is something between them", () => {
    expect(keptRange(config([[0, 5], [10, 15]]), 30)).toEqual({ start: 0, end: 15, duration: 10, trimmed: true, pieces: [{ start: 0, end: 5 }, { start: 10, end: 15 }] });
    // Split without dropping anything: exactly the plain range, so the render is the one it always was.
    expect(keptRange(config([[0, 12], [12, 30]]), 30)).toEqual({ start: 0, end: 30, duration: 30, trimmed: false });
    expect(keptRange(config([[2, 12], [12, 20]]), 30)).toEqual({ start: 2, end: 20, duration: 18, trimmed: true });
    // Moved: the same seconds in another order are not the plain video.
    expect(keptRange(config([[12, 30], [0, 12]]), 30)).toMatchObject({ start: 0, end: 30, duration: 30, trimmed: true, pieces: [{ start: 12, end: 30 }, { start: 0, end: 12 }] });
  });

  test("at most `max` seconds: the last pieces give way", () => {
    expect(keptRange(config([[0, 100], [150, 300]]), 400, 180)).toMatchObject({ start: 0, end: 230, duration: 180, pieces: [{ start: 0, end: 100 }, { start: 150, end: 230 }] });
    expect(keptRange(config([[0, 180], [200, 300]]), 400, 180)).toEqual({ start: 0, end: 180, duration: 180, trimmed: true });
    expect(keptRange({}, 300, 180)).toEqual({ start: 0, end: 180, duration: 180, trimmed: false });
  });
});

describe("the video's seconds and the reel's", () => {
  const range = keptRange(config([[2, 5], [10, 15]]), 30);
  const moved = keptRange(config([[10, 15], [2, 5]]), 30);

  test("a moment lands where its picture plays; one in a dropped part at the next picture", () => {
    expect([2, 4, 5, 7, 10, 12, 14.9].map((t) => reelSecond(t, range))).toEqual([0, 2, 3, 3, 3, 5, 7.9]);
    expect(reelSecond(0, range)).toBe(0);
    expect(reelSecond(20, range)).toBe(8);
    expect([10, 12, 2, 4].map((t) => reelSecond(t, moved))).toEqual([0, 2, 5, 7]);
  });

  test("and back", () => {
    expect([0, 2, 3, 5, 8].map((t) => sourceSecond(t, range))).toEqual([2, 4, 10, 12, 15]);
    expect([0, 4.5, 5, 7, 8].map((t) => sourceSecond(t, moved))).toEqual([10, 14.5, 2, 4, 5]);
    expect(sourceSecond(-1, range)).toBe(2);
    expect(sourceSecond(99, range)).toBe(15);
  });

  test("a window: what is left of it, joined over a dropped part", () => {
    expect(windowInReel(3, 12, range)).toEqual({ start: 1, end: 5 });
    expect(windowInReel(6, 9, range)).toBeNull();
    expect(windowInReel(0, null, range)).toEqual({ start: 0, end: 8 });
    expect(windowInReel(11, null, range)).toEqual({ start: 4, end: 8 });
    // Torn apart by a move: the longer part, not a window over what lies between.
    expect(windowInReel(4, 12, moved)).toEqual({ start: 0, end: 2 });
  });

  test("lines: shifted, cut at the pieces, one line over a dropped part stays one line", () => {
    const lines = [
      { start: 0, end: 2.5, text: "awal" },
      { start: 4, end: 11, text: "terbelah dua", words: [{ start: 4, end: 5, text: "terbelah" }, { start: 6, end: 9, text: "hilang" }, { start: 10, end: 11, text: "dua" }] },
      { start: 6, end: 9, text: "dibuang" },
      { start: 12, end: 14, text: "akhir" },
    ];
    const got = linesInReel(lines, 0, range);
    expect(got.map((l) => [l.text, l.start, l.end])).toEqual([["awal", 0, 0.5], ["terbelah dua", 2, 4], ["akhir", 5, 7]]);
    expect(got[1].words?.map((w) => [w.text, w.start, w.end])).toEqual([["terbelah", 2, 3], ["dua", 3, 4]]);
    // With the global offset the text moves against the picture, then the cut applies.
    expect(linesInReel(lines, 1, range).map((l) => [l.text, l.start])).toEqual([["awal", 0], ["terbelah dua", 3], ["akhir", 6]]);
    // Reordered: lines come back in the reel's order.
    expect(linesInReel(lines, 0, moved).map((l) => l.text)).toEqual(["terbelah dua", "akhir", "awal", "terbelah dua"]);
    expect(lines[1].start).toBe(4);
  });
});

describe("editing the pieces", () => {
  test("split at the playhead: two pieces, nothing lost", () => {
    expect(splitPiece({}, 12, 30)).toEqual({ mediaPieces: [{ start: 0, end: 12 }, { start: 12, end: 30 }], mediaTrimStart: 0, mediaTrimEnd: null });
    expect(splitPiece({ mediaTrimStart: 4, mediaTrimEnd: 20 }, 12.04, 30)).toEqual({ mediaPieces: [{ start: 4, end: 12 }, { start: 12, end: 20 }], mediaTrimStart: 4, mediaTrimEnd: 20 });
    expect(splitPiece(config([[0, 5], [10, 15]]), 12, 30)?.mediaPieces).toEqual([{ start: 0, end: 5 }, { start: 10, end: 12 }, { start: 12, end: 15 }]);
    // Outside the pieces, or closer than half a second to an edge: no split.
    expect(splitPiece(config([[0, 5], [10, 15]]), 7, 30)).toBeNull();
    expect(splitPiece({}, 0.3, 30)).toBeNull();
    expect(splitPiece({}, 29.8, 30)).toBeNull();
  });

  test("dropping a piece; the last one stays, and one left is a plain cut again", () => {
    const three = config([[0, 5], [5, 12], [12, 30]]);
    expect(dropPiece(three, 1, 30)).toEqual({ mediaPieces: [{ start: 0, end: 5 }, { start: 12, end: 30 }], mediaTrimStart: 0, mediaTrimEnd: null });
    expect(dropPiece(config([[0, 5], [5, 12]]), 0, 30)).toEqual({ mediaPieces: null, mediaTrimStart: 5, mediaTrimEnd: 12 });
    expect(dropPiece({ mediaTrimStart: 3 }, 0, 30)).toBeNull();
    expect(dropPiece(three, 9, 30)).toBeNull();
  });

  test("moving a piece in the play order keeps the outer bounds", () => {
    expect(movePiece(config([[0, 5], [10, 15]]), 1, -1, 30)).toEqual({ mediaPieces: [{ start: 10, end: 15 }, { start: 0, end: 5 }], mediaTrimStart: 0, mediaTrimEnd: 15 });
    expect(movePiece(config([[0, 5], [10, 15]]), 0, -1, 30)).toBeNull();
    expect(movePiece(config([[0, 5], [10, 15]]), 1, 1, 30)).toBeNull();
  });

  test("an edge stops at its neighbour, the video's end and half a second", () => {
    const two = config([[0, 5], [10, 15]]);
    const edge = (index: number, side: "start" | "end", to: number) => trimPieceEdge(two, index, side, to, 30)?.mediaPieces?.map((p) => [p.start, p.end]);
    expect(edge(0, "end", 7)).toEqual([[0, 7], [10, 15]]);
    expect(edge(0, "end", 12)).toEqual([[0, 10], [10, 15]]);
    expect(edge(1, "start", 2)).toEqual([[0, 5], [5, 15]]);
    expect(edge(1, "end", 99)).toEqual([[0, 5], [10, 30]]);
    expect(edge(1, "start", 14.9)).toEqual([[0, 5], [14.5, 15]]);
    // One piece: the plain cut's two keys.
    expect(trimPieceEdge({ mediaTrimStart: 4 }, 0, "end", 20, 30)).toEqual({ mediaPieces: null, mediaTrimStart: 4, mediaTrimEnd: 20 });
    expect(trimPieceEdge({ mediaTrimStart: 4 }, 0, "end", 30, 30)).toEqual({ mediaPieces: null, mediaTrimStart: 4, mediaTrimEnd: null });
  });

  test("the saved form: tenths of a second, and 20 pieces at most", () => {
    expect(piecesPatch([{ start: 0.04, end: 5.26 }], 30)).toEqual({ mediaPieces: null, mediaTrimStart: 0, mediaTrimEnd: 5.3 });
    const many = config(Array.from({ length: 20 }, (_, i) => [i * 2, i * 2 + 2] as [number, number]));
    expect(splitPiece(many, 1, 40)).toBeNull();
  });
});

import { cutConfig, REELS_CARD_DEFAULTS, reelsCardRange, reelsCardVideoFilter, validateReelsCard, videoCutInputArgs, windowsInReel } from "../packages/template-engine/src";

describe("a config in the reel's seconds, in pieces", () => {
  const range = keptRange(config([[2, 5], [10, 15]]), 30);
  test("the first piece is read by the design's own input", () => {
    expect(videoCutInputArgs(range)).toEqual(["-ss", "2", "-t", "3"]);
    expect(videoCutInputArgs(keptRange(config([[0, 5], [10, 15]]), 30))).toEqual(["-t", "5"]);
  });
  test("Reels Card: the card, logo and inserts stay on their picture; what is left out disappears", () => {
    const card = { ...REELS_CARD_DEFAULTS, ...config([[2, 5], [10, 15]]), cardStartSeconds: 4, cardDurationSeconds: 7, logoStartSeconds: 0, logoDurationSeconds: null,
      inserts: [{ id: "a", assetId: "x", start: 11, duration: 2 }, { id: "b", assetId: "x", start: 6, duration: 2 }, { id: "c", assetId: "x", start: 12, duration: null }] };
    const out = cutConfig(card, range);
    expect(out).toMatchObject({ cardVisible: true, cardStartSeconds: 2, cardDurationSeconds: 2, logoStartSeconds: 0, logoDurationSeconds: null, mediaTrimStart: 0, mediaTrimEnd: null, mediaPieces: null });
    expect(out.inserts.map((i: any) => [i.id, i.start, i.duration])).toEqual([["a", 4, 2], ["c", 5, null]]);
    expect(cutConfig({ ...card, cardStartSeconds: 6, cardDurationSeconds: 2, logoStartSeconds: 6, logoDurationSeconds: 1 }, range)).toMatchObject({ cardVisible: false, logoType: "none" });
  });
  test("Reels Card's own range and checks know the pieces", () => {
    expect(reelsCardRange({ ...config([[2, 5], [10, 15]]), mediaTrimStart: 2, mediaTrimEnd: 15 }, 30)).toMatchObject({ start: 2, end: 15, duration: 8 });
    expect(validateReelsCard({ ...REELS_CARD_DEFAULTS, ...config([[2, 5], [10, 15]]), mediaTrimStart: 2, mediaTrimEnd: 15 }, 30)).toBeNull();
  });
  test("a window torn apart by a move is shown in every part it has", () => {
    const moved = keptRange(config([[10, 20], [0, 10]]), 20);
    expect(windowsInReel(2, null, moved)).toEqual([{ start: 0, end: 10 }, { start: 12, end: 20 }]);
    const card = cutConfig({ ...REELS_CARD_DEFAULTS, ...config([[10, 20], [0, 10]]), cardStartSeconds: 2, cardDurationSeconds: null, inserts: [{ id: "a", assetId: "x", start: 8, duration: 4, x: 0, y: 0, width: 300, height: null }] }, moved);
    const filter = reelsCardVideoFilter({ ...card, inserts: [] }, 20);
    expect(filter).toContain("enable='gte(t,0)*lt(t,10)+gte(t,12)*lt(t,20)'");
    // An insert becomes one per part, each with its own fade.
    expect(card.inserts.map((i: any) => [i.start, i.duration])).toEqual([[0, 2], [18, 2]]);
    expect(new Set(card.inserts.map((i: any) => i.id)).size).toBe(2);
    const layered = cutConfig({ layerCardStart: 3, layerCardDuration: null }, keptRange(config([[12, 20], [0, 12]]), 20));
    expect(layered.layerCardWindows).toEqual([{ start: 0, end: 8 }, { start: 11, end: 20 }]);
    // In one part nothing extra is written.
    expect(cutConfig({ layerCardStart: 4, layerCardDuration: 7 }, range).layerCardWindows).toBeUndefined();
  });
  test("the two plain keys changed by somebody who does not know pieces win over the list", () => {
    const saved = { ...config([[0, 5], [10, 15]]), mediaTrimStart: 0, mediaTrimEnd: 15 };
    expect(pairs(mediaPieces(saved, 30))).toEqual([[0, 5], [10, 15]]);
    expect(pairs(mediaPieces({ ...saved, mediaTrimEnd: 12 }, 30))).toEqual([[0, 12]]);
    expect(pairs(mediaPieces({ ...saved, mediaTrimStart: 3 }, 30))).toEqual([[3, 15]]);
    // "To the end" is not a disagreement: the list may stop at what another design could read.
    expect(pairs(mediaPieces({ ...config([[0, 5], [10, 30]]), mediaTrimStart: 0, mediaTrimEnd: null }, 30))).toEqual([[0, 5], [10, 30]]);
  });
  test("a builder card and a quote", () => {
    expect(cutConfig({ layerCardStart: 4, layerCardDuration: 7 }, range)).toMatchObject({ layerCardStart: 2, layerCardDuration: 2 });
    expect(cutConfig({ layerCardStart: 6, layerCardDuration: 2 }, range)).toMatchObject({ layerCardStart: 8, layerCardDuration: null });
    const quote = cutConfig({ quoteOffset: 0, quoteTiming: { start: 4, end: 11, words: [{ start: 4, end: 4.5, text: "a" }, { start: 6, end: 7, text: "b" }, { start: 10.5, end: 11, text: "c" }] } }, range);
    expect(quote.quoteTiming.words.map((w: any) => w.start)).toEqual([2, 3, 3.5]);
  });
});
