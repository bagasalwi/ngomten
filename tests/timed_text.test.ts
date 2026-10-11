import { expect, test } from "bun:test";
import { parseLrc, shiftTimedLines, sliceTimedLines } from "../packages/shared/src/timed-text";
import { buildAssDocument, toAssColor, toAssTime, escapeAssText } from "../packages/template-engine/src/timed-text";

test("parseLrc reads synced lines, ends each at the next start, drops empty lines", () => {
  const lines = parseLrc("[ar:YOASOBI]\n[00:00.58]Couldn't beat her smile\n[00:03.54]Secret side\n[00:05.00]\n[00:06.10]End", 4);
  expect(lines.map(l => [l.start, l.end, l.text])).toEqual([[0.58, 3.54, "Couldn't beat her smile"], [3.54, 5, "Secret side"], [6.1, 10.1, "End"]]);
});

test("slice and shift keep timings on the clip timeline", () => {
  const lines = [{ start: 10, end: 14, text: "a", words: [{ start: 10, end: 12, text: "a" }] }, { start: 20, end: 24, text: "b" }];
  expect(sliceTimedLines(lines, 12, 22).map(l => [l.start, l.end])).toEqual([[0, 2], [8, 10]]);
  expect(shiftTimedLines(lines, -11)[0]).toMatchObject({ start: 0, end: 3 });
});

test("ASS helpers format colours, times and literal text", () => {
  expect(toAssColor("#F1FF32")).toBe("&H0032FFF1");
  expect(toAssColor("#000000", 0.6)).toBe("&H66000000");
  expect(toAssTime(3723.456)).toBe("1:02:03.46");
  expect(escapeAssText("{bad}\nline")).toBe("bad\\Nline");
});

test("buildAssDocument writes karaoke fills and secondary lines", () => {
  const doc = buildAssDocument(
    [{ start: 1, end: 3, text: "Hello world", words: [{ start: 1, end: 1.5, text: "Hello" }, { start: 2, end: 3, text: "world" }], translation: "Halo dunia" }],
    { highlightColor: "#F1FF32" },
    { karaoke: true, showTranslation: true },
  );
  expect(doc).toContain("PlayResX: 1080");
  expect(doc).toContain("Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,{\\kf50}Hello {\\k50}{\\kf100}world");
  expect(doc).toContain("Halo dunia");
});
