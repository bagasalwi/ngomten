import { expect, test } from "bun:test";
import { previewScale } from "../apps/web/src/lib/preview-scale";

test("tidak membesar di desktop", () => expect(previewScale(500)).toBe(1));
test("mengecil di HP", () => expect(previewScale(300)).toBeCloseTo(0.8333, 3));
test("fallback aman untuk lebar tidak valid", () => {
  expect(previewScale(0)).toBe(1);
  expect(previewScale(Number.NaN)).toBe(1);
});
test("dibatasi tinggi layar agar muat satu viewport", () => {
  // 9:16 → tinggi logis 640; ruang 480 → skala 0.75
  expect(previewScale(500, 360, 480, 640)).toBeCloseTo(0.75, 3);
});
test("batas tinggi tidak membuat preview lebih kecil dari 50%", () => {
  expect(previewScale(500, 360, 100, 640)).toBe(0.5);
});
test("lebar tetap menang bila lebih sempit dari batas tinggi", () => {
  expect(previewScale(270, 360, 2000, 640)).toBeCloseTo(0.75, 3);
});
