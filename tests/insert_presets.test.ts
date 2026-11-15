import { expect, test } from "bun:test";
import { REELS_CAPTION_ZONE } from "../packages/template-engine/src";
import { INSERT_PRESETS, insertPresetPatch } from "../apps/web/src/lib/insert-presets";

const LANDSCAPE = 16 / 9, PORTRAIT = 3 / 4;
const bottomOf = (patch: { y?: number; width?: number }, aspect: number) => (patch.y ?? 0) + Math.round((patch.width ?? 0) / aspect);

test("four presets, each with a name and a hint", () => {
  expect(INSERT_PRESETS.map((preset) => preset.id)).toEqual(["full", "center", "corner", "sticker"]);
  for (const preset of INSERT_PRESETS) { expect(preset.label.length).toBeGreaterThan(0); expect(preset.hint.length).toBeGreaterThan(0); }
});

test("Penuh: nearly the frame's width, in the middle of the room between the logo row and the caption", () => {
  const patch = insertPresetPatch("full", LANDSCAPE);
  expect(patch).toMatchObject({ width: 1000, x: 40, height: null, shadow: true });
  // 1000 / (16:9) = 563 tall, centred in 260 … 1460.
  expect(patch.y).toBe(Math.round(260 + (1920 - REELS_CAPTION_ZONE - 40 - 260 - 563) / 2));
});

test("a tall picture is made narrower so it stays above the caption", () => {
  const patch = insertPresetPatch("full", PORTRAIT);
  expect(bottomOf(patch, PORTRAIT)).toBeLessThanOrEqual(1920 - REELS_CAPTION_ZONE - 40);
  expect(patch.y).toBeGreaterThanOrEqual(260);
  expect(patch.x).toBe(Math.round((1080 - patch.width!) / 2));
});

test("Kartu tengah: smaller, centred both ways", () => {
  const patch = insertPresetPatch("center", LANDSCAPE);
  expect(patch).toMatchObject({ width: 720, x: 180, height: null });
});

test("Pojok kanan atas: small, under the logo row, 40 px from the right", () => {
  expect(insertPresetPatch("corner", LANDSCAPE)).toMatchObject({ width: 340, x: 700, y: 260, height: null });
});

test("Stiker kiri bawah: small, just above the caption", () => {
  const patch = insertPresetPatch("sticker", LANDSCAPE);
  expect(patch).toMatchObject({ width: 300, x: 40, height: null });
  expect(bottomOf(patch, LANDSCAPE)).toBe(1920 - REELS_CAPTION_ZONE - 40);
});

test("a preset sets the size, the place and the frame, never the picture or its time", () => {
  for (const preset of INSERT_PRESETS) {
    const keys = Object.keys(insertPresetPatch(preset.id, LANDSCAPE)).sort();
    expect(keys).toEqual(["height", "radius", "shadow", "width", "x", "y"]);
  }
});

test("an unknown ratio is treated as 4:3", () => {
  expect(insertPresetPatch("corner", 0)).toEqual(insertPresetPatch("corner", 4 / 3));
});
