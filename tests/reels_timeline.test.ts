import { describe, expect, test } from "bun:test";
import {
  TIMELINE_SCALE, applyClipTiming, applyTimedLineTiming, clipRow, moveClip, reelsTimelineClips, snapCandidates, snapTime, tickLabel, timedLineClips, timedLineIndex, timelineRows, timelineScale, timelineStartsFolded, timelineTicks, trimEnd, trimStart, trimVideo,
} from "../apps/web/src/lib/reels-timeline";

/** The Reels Card timeline's maths (9 Nov 2026): clips from the config, moving and trimming with snaps. */

const insertA = { id: "ins_a", assetId: "ast_1", start: 2, duration: 3, x: 180, y: 520, width: 720, height: null, radius: 32, shadow: true, fade: true };
const insertB = { ...insertA, id: "ins_b", assetId: "ast_2", start: 6, duration: null };
const config = { cardStartSeconds: 0, cardDurationSeconds: 5, inserts: [insertA, insertB] };
const assets = [{ id: "ast_1", storageKey: "a.png", originalFilename: "poster.png" }, { id: "ast_2", storageKey: "b.png" }];

describe("Reels Card timeline", () => {
  test("scale fits the video between 36 and 140 px per second; ticks keep labels 44 px apart", () => {
    expect(timelineScale(400, 10)).toBe(40);
    expect(timelineScale(400, 2)).toBe(TIMELINE_SCALE.max);
    expect(timelineScale(400, 180)).toBe(TIMELINE_SCALE.min);
    expect(timelineScale(0, 10)).toBe(TIMELINE_SCALE.max);
    expect(timelineTicks(10, 40)).toEqual({ step: 2, ticks: [0, 2, 4, 6, 8, 10] });
    expect(timelineTicks(3, 140).ticks).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3]);
    expect(timelineTicks(180, 36).step).toBe(2);
    expect(timelineTicks(7.5, 50).ticks).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect([tickLabel(2), tickLabel(2.5), tickLabel(65), tickLabel(120)]).toEqual(["2", "2,5", "1:05", "2:00"]);
  });

  test("clips: the card first, then the inserts in draw order, open ends at the video's end", () => {
    const clips = reelsTimelineClips(config, 10, assets);
    expect(clips.map((clip) => [clip.id, clip.kind, clip.label, clip.start, clip.end, clip.openEnd])).toEqual([
      ["card", "card", "Kartu", 0, 5, false], ["logo", "logo", "Logo", 0, 10, true], ["ins_a", "insert", "poster.png", 2, 5, false], ["ins_b", "insert", "Gambar 2", 6, 10, true],
    ]);
    expect(clips[2].thumb).toBe("/api/storage/a.png");
    expect(reelsTimelineClips({ ...config, cardVisible: false, logoType: "none" }, 10).map((clip) => clip.id)).toEqual(["ins_a", "ins_b"]);
    // Waktu logo: a timed logo row; its timing is written to the logo's seconds.
    expect(reelsTimelineClips({ logoStartSeconds: 1, logoDurationSeconds: 2, cardVisible: false }, 10)).toEqual([{ id: "logo", kind: "logo", part: "logo", label: "Logo", start: 1, end: 3, openEnd: false }]);
    expect(reelsTimelineClips(config, 10, assets).map((clip) => clip.part)).toEqual(["card", "logo", "insert:ins_a", "insert:ins_b"]);
    expect(applyClipTiming({}, "logo", { start: 2, duration: null })).toEqual({ logoStartSeconds: 2, logoDurationSeconds: null });
    // A clip past the video's end is cut at the end.
    expect(reelsTimelineClips({ cardStartSeconds: 8, cardDurationSeconds: 5 }, 10)[0].end).toBe(10);
  });

  test("moving keeps the length, stays inside the video and snaps to the nearer edge", () => {
    const clips = reelsTimelineClips(config, 10, assets);
    const a = clips[2];
    expect(moveClip(a, 1.04, 10)).toEqual({ start: 3, duration: 3 });
    expect(moveClip(a, -5, 10)).toEqual({ start: 0, duration: 3 });
    expect(moveClip(a, 9, 10)).toEqual({ start: 7, duration: 3 });
    // Snaps: the start to ins_b's start (6) when within tolerance; the end to the card's end (5).
    const snaps = snapCandidates(clips, a.id, 10, 40);
    expect(snaps).toEqual(expect.arrayContaining([0, 10, 1, 9, 5, 6]));
    expect(moveClip(a, 3.9, 10, snaps, 0.2)).toEqual({ start: 6, duration: 3 });
    expect(moveClip(a, 0.15, 10, snaps, 0.2)).toEqual({ start: 2, duration: 3 });
    // An open-ended clip only moves its start.
    expect(moveClip(clips[3], -2, 10)).toEqual({ start: 4, duration: null });
    expect(moveClip(clips[3], 10, 10)).toEqual({ start: 9.9, duration: null });
  });

  test("trimming: the start keeps the end, the end at the video's end means sampai akhir", () => {
    const clips = reelsTimelineClips(config, 10, assets);
    const a = clips[2];
    expect(trimStart(a, 1, 10)).toEqual({ start: 3, duration: 2 });
    expect(trimStart(a, 5, 10)).toEqual({ start: 4.9, duration: 0.1 });
    expect(trimStart(a, -3, 10)).toEqual({ start: 0, duration: 5 });
    expect(trimEnd(a, 2, 10)).toEqual({ start: 2, duration: 5 });
    expect(trimEnd(a, -5, 10)).toEqual({ start: 2, duration: 0.1 });
    expect(trimEnd(a, 5, 10)).toEqual({ start: 2, duration: null });
    expect(trimEnd(a, 4.9, 10, [10], 0.2)).toEqual({ start: 2, duration: null });
    // An open end stays open when its start is trimmed; trimming its end closes it.
    expect(trimStart(clips[3], 1, 10)).toEqual({ start: 7, duration: null });
    expect(trimEnd(clips[3], -2, 10)).toEqual({ start: 6, duration: 2 });
    expect(snapTime(4.95, [5, 0], 0.1)).toBe(5);
    expect(snapTime(4.5, [5, 0], 0.1)).toBe(4.5);
  });

  test("the timing is written to the card's seconds or the insert's fields", () => {
    expect(applyClipTiming(config, "card", { start: 1.5, duration: null })).toMatchObject({ cardStartSeconds: 1.5, cardDurationSeconds: null });
    const next = applyClipTiming(config, "ins_b", { start: 4, duration: 2 });
    expect(next.inserts.map((insert: any) => [insert.id, insert.start, insert.duration])).toEqual([["ins_a", 2, 3], ["ins_b", 4, 2]]);
    expect(next.inserts[1]).toMatchObject({ assetId: "ast_2", width: 720 });
  });
});

describe("Potong video on the timeline", () => {
  const clips = reelsTimelineClips({ cardStartSeconds: 3, cardDurationSeconds: 2, inserts: [], logoType: "none" }, 8);
  test("clips cannot be dragged before the kept part", () => {
    expect(moveClip(clips[0], -5, 8, [], 0, 2)).toEqual({ start: 2, duration: 2 });
    expect(trimStart(clips[0], -5, 8, [], 0, 2)).toEqual({ start: 2, duration: 3 });
    expect(snapCandidates(clips, "x", 8, 40, [2])).toContain(2);
  });
  test("the video track's ends: half a second apart at least, an end at the video's end means to the end", () => {
    const range = { start: 2, end: 7 };
    expect(trimVideo(range, "start", 1, 10)).toEqual({ mediaTrimStart: 3, mediaTrimEnd: 7 });
    expect(trimVideo(range, "start", 9, 10)).toEqual({ mediaTrimStart: 6.5, mediaTrimEnd: 7 });
    expect(trimVideo(range, "start", -5, 10)).toEqual({ mediaTrimStart: 0, mediaTrimEnd: 7 });
    expect(trimVideo(range, "end", 5, 10)).toEqual({ mediaTrimStart: 2, mediaTrimEnd: null });
    expect(trimVideo(range, "end", 2.9, 10, [10], 0.2)).toEqual({ mediaTrimStart: 2, mediaTrimEnd: null });
    expect(trimVideo(range, "end", -9, 10)).toEqual({ mediaTrimStart: 2, mediaTrimEnd: 2.5 });
    expect(trimVideo({ start: 0, end: 10 }, "end", -1.96, 10, [8], 0.1)).toEqual({ mediaTrimStart: 0, mediaTrimEnd: 8 });
  });
});

describe("timed-text rows and the waveform helpers", () => {
  test("subtitle and lyric lines become clips on one row, shifted by the offset and cut at the end", () => {
    const lines = [{ start: 0.5, end: 2, text: "Halo  dunia" }, { start: 2, end: 4.5, text: "" }, { start: 9.8, end: 12, text: "late" }, { start: 11, end: 12, text: "gone" }];
    const clips = timedLineClips(lines, "subtitle", 10, 0.2);
    // A line that starts at or after the video's end is not drawn.
    expect(clips.map((clip) => [clip.id, clip.row, clip.part, clip.label, clip.start, clip.end])).toEqual([
      ["sub:0", "subtitle", "subtitle:0", "Halo dunia", 0.7, 2.2], ["sub:1", "subtitle", "subtitle:1", "Baris 2", 2.2, 4.7],
    ]);
    expect(timedLineClips([{ start: 9.95, end: 12, text: "edge" }], "subtitle", 10).map((clip) => [clip.start, clip.end])).toEqual([[9.95, 10.05]]);
    expect(timedLineClips(lines, "lyric", 10)[0]).toMatchObject({ id: "lyric:0", kind: "lyric", row: "lyric", part: "lyric:0" });
    expect([timedLineIndex("sub:3"), timedLineIndex("lyric:12"), timedLineIndex("card"), timedLineIndex("insert:a")]).toEqual([3, 12, null, null]);
    // Rows: the card and logo alone, every subtitle together.
    const rows = timelineRows([...reelsTimelineClips({ inserts: [] }, 10), ...clips]);
    expect(rows.map((row) => [row.row, row.kind, row.clips.length])).toEqual([["card", "card", 1], ["logo", "logo", 1], ["subtitle", "subtitle", 2]]);
    expect(clipRow({ id: "x", kind: "insert", label: "", start: 0, end: 1, openEnd: false })).toBe("x");
  });
  test("a dragged line writes its own start and end back in source time", () => {
    const lines = [{ start: 0.5, end: 2, text: "a", words: [{ text: "a", start: 0.5, end: 2 }] }, { start: 2, end: 4.5, text: "b" }];
    const next = applyTimedLineTiming(lines, 1, { start: 3.2, duration: 1.5 }, 0.2);
    expect(next[1]).toEqual({ start: 3, end: 4.5, text: "b" });
    expect(next[0]).toBe(lines[0]);
    expect(applyTimedLineTiming(lines, 0, { start: 0, duration: null })[0]).toMatchObject({ start: 0, end: 0.1 });
  });
});

describe("timeline zoom, removing a clip, and the builder reel's card clip", () => {
  test("zoom multiplies the fitted scale, within what stays usable", async () => {
    const { TIMELINE_ZOOM_STEPS, stepTimelineZoom, timelineScale } = await import("../apps/web/src/lib/reels-timeline");
    expect(TIMELINE_ZOOM_STEPS).toContain(1);
    // 104 s in 400 px: 36 px per second at 1× (the strip scrolls); the smallest step shows more of it.
    expect(timelineScale(400, 104, 1)).toBe(36);
    expect(timelineScale(400, 104, 0.25)).toBe(9);
    expect(timelineScale(400, 104, 4)).toBe(144);
    // The default (no zoom given) is unchanged.
    expect(timelineScale(400, 10)).toBe(40);
    expect(timelineScale(400, 10, 2)).toBe(80);
    // Never past 600 px or under 2 px per second.
    expect(timelineScale(400, 2, 8)).toBe(600);
    expect(timelineScale(400, 3600, 0.25)).toBe(9);
    expect(stepTimelineZoom(1, 1)).toBe(2);
    expect(stepTimelineZoom(1, -1)).toBe(0.5);
    expect(stepTimelineZoom(TIMELINE_ZOOM_STEPS[TIMELINE_ZOOM_STEPS.length - 1], 1)).toBe(TIMELINE_ZOOM_STEPS[TIMELINE_ZOOM_STEPS.length - 1]);
    expect(stepTimelineZoom(TIMELINE_ZOOM_STEPS[0], -1)).toBe(TIMELINE_ZOOM_STEPS[0]);
  });

  test("Delete on an insert's clip removes that insert; the card and the logo are not removed this way", async () => {
    const { removeClip } = await import("../apps/web/src/lib/reels-timeline");
    const next = removeClip(config as any, "ins_a");
    expect(next?.inserts.map((insert: any) => insert.id)).toEqual(["ins_b"]);
    expect(removeClip(config as any, "card")).toBeNull();
    expect(removeClip(config as any, "logo")).toBeNull();
    expect(removeClip(config as any, "missing")).toBeNull();
  });

  test("a builder reel's floating card is one clip from Waktu kartu, and its timing writes those two keys", async () => {
    const { layerCardClips, applyLayerCardTiming } = await import("../apps/web/src/lib/reels-timeline");
    // No floating card in the design: no clip.
    expect(layerCardClips({}, 30, false)).toEqual([]);
    // Shown for the whole video by default: an open-ended clip from 0.
    expect(layerCardClips({}, 30, true)).toEqual([{ id: "card", kind: "card", part: "kartu", label: "Kartu", start: 0, end: 30, openEnd: true }]);
    expect(layerCardClips({ layerCardStart: 2, layerCardDuration: 3 }, 30, true)[0]).toMatchObject({ start: 2, end: 5, openEnd: false });
    expect(layerCardClips({ layerCardStart: 2, layerCardDuration: null }, 30, true)[0]).toMatchObject({ start: 2, end: 30, openEnd: true });
    // A start past the video's end still draws a clip the person can grab, at the end.
    expect(layerCardClips({ layerCardStart: 40, layerCardDuration: 3 }, 30, true)[0]).toMatchObject({ start: 30, end: 30 });
    expect(applyLayerCardTiming({ headline: "x" }, { start: 2.5, duration: 4 })).toEqual({ headline: "x", layerCardStart: 2.5, layerCardDuration: 4 });
    expect(applyLayerCardTiming({ layerCardStart: 2, layerCardDuration: 3 }, { start: 0, duration: null })).toEqual({ layerCardStart: 0, layerCardDuration: null });
  });
});

describe("the timeline starts folded where there is little room", () => {
  test("a phone folds a timeline of more than three rows", () => {
    expect(timelineStartsFolded(4, { width: 390, height: 844 })).toBe(true);
    expect(timelineStartsFolded(3, { width: 390, height: 844 })).toBe(false);
  });
  test("a short screen (a 720 px laptop) folds any timeline with more than one row, so the preview keeps its height", () => {
    expect(timelineStartsFolded(2, { width: 1280, height: 720 })).toBe(true);
    expect(timelineStartsFolded(1, { width: 1280, height: 720 })).toBe(false);
  });
  test("a taller desktop shows every row", () => {
    expect(timelineStartsFolded(5, { width: 1440, height: 900 })).toBe(false);
    expect(timelineStartsFolded(5, { width: 1366, height: 768 })).toBe(false);
  });
});
