import { expect, test } from "bun:test";
import { previewScale } from "../apps/web/src/lib/preview-scale";

test("tidak membesar di desktop", () => expect(previewScale(500)).toBe(1));
test("mengecil di HP", () => expect(previewScale(300)).toBeCloseTo(0.8333, 3));
test("fallback aman untuk lebar tidak valid", () => {
  expect(previewScale(0)).toBe(1);
  expect(previewScale(Number.NaN)).toBe(1);
});
