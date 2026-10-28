import { describe, expect, test } from "bun:test";
import {
  answerMessage, backoffDelay, BACKOFF_MAX_MS, encodings, fingerprint, fitSize, imagePlan, keepEncoded, MAX_IMAGE_EDGE,
  nextPartSize, PART_MAX_BYTES, PART_MIN_BYTES, PART_START_BYTES, PARTS_FROM_BYTES, percent, planParts, renamed,
  retryableStatus, sendsInParts, SMALL_IMAGE_BYTES, UploadError,
} from "../apps/web/src/lib/upload/plan";

const MB = 1024 * 1024;
const file = (name: string, type: string, size = 2 * MB) => ({ name, type, size });

describe("images before upload", () => {
  test("photos are shrunk, GIF and SVG are left alone, HEIC is converted, small files go as they are", () => {
    expect(imagePlan(file("a.jpg", "image/jpeg"))).toBe("shrink");
    expect(imagePlan(file("a.png", "image/png"))).toBe("shrink");
    expect(imagePlan(file("a.webp", "image/webp"))).toBe("shrink");
    expect(imagePlan(file("a.gif", "image/gif", 9 * MB))).toBe("keep");
    expect(imagePlan(file("a.svg", "image/svg+xml", 3 * MB))).toBe("keep");
    expect(imagePlan(file("clip.mp4", "video/mp4", 80 * MB))).toBe("keep");
    expect(imagePlan(file("IMG_1.HEIC", "image/heic"))).toBe("convert");
    expect(imagePlan(file("IMG_1.heif", "", 100))).toBe("convert");
    expect(imagePlan(file("logo.png", "image/png", SMALL_IMAGE_BYTES))).toBe("keep");
    expect(imagePlan(file("logo.png", "image/png", SMALL_IMAGE_BYTES + 1))).toBe("shrink");
  });

  test("the long side fits 2160 px, the shape stays, small images keep their size", () => {
    expect(MAX_IMAGE_EDGE).toBe(2160);
    expect(fitSize(4032, 3024)).toEqual({ width: 2160, height: 1620 });
    expect(fitSize(3024, 4032)).toEqual({ width: 1620, height: 2160 });
    expect(fitSize(6000, 1000)).toEqual({ width: 2160, height: 360 });
    expect(fitSize(1080, 1350)).toEqual({ width: 1080, height: 1350 });
    expect(fitSize(2160, 2160)).toEqual({ width: 2160, height: 2160 });
    expect(fitSize(100000, 1)).toEqual({ width: 2160, height: 1 });
  });

  test("WebP first, JPEG as fallback; transparent images never JPEG; social photos JPEG", () => {
    expect(encodings({ alpha: false }).map((e) => e.type)).toEqual(["image/webp", "image/jpeg"]);
    expect(encodings({ alpha: false })[0].quality).toBe(0.85);
    expect(encodings({ alpha: true }).map((e) => e.type)).toEqual(["image/webp", "image/png"]);
    expect(encodings({ alpha: true, social: true }).map((e) => e.type)).toEqual(["image/webp", "image/png"]);
    expect(encodings({ alpha: false, social: true }).map((e) => e.type)).toEqual(["image/jpeg"]);
  });

  test("the re-encoded file is kept only when smaller (always for HEIC)", () => {
    expect(keepEncoded("shrink", 3 * MB, 900_000)).toBe(true);
    expect(keepEncoded("shrink", 600_000, 700_000)).toBe(false);
    expect(keepEncoded("shrink", 600_000, 600_000)).toBe(false);
    expect(keepEncoded("convert", 600_000, 700_000)).toBe(true);
    expect(keepEncoded("convert", 600_000, null)).toBe(false);
    expect(keepEncoded("shrink", 600_000, 0)).toBe(false);
  });

  test("names follow the new type", () => {
    expect(renamed("IMG_0001.HEIC", "image/webp")).toBe("IMG_0001.webp");
    expect(renamed("foto liburan.jpeg", "image/jpeg")).toBe("foto liburan.jpg");
    expect(renamed("logo", "image/png")).toBe("logo.png");
    expect(renamed(".png", "image/webp")).toBe("gambar.webp");
    expect(renamed("clip.mp4", "video/mp4")).toBe("clip.mp4");
  });
});

describe("pieces", () => {
  test("files over 5 MB go in pieces", () => {
    expect(PARTS_FROM_BYTES).toBe(5 * MB);
    expect(sendsInParts(5 * MB)).toBe(false);
    expect(sendsInParts(5 * MB + 1)).toBe(true);
  });

  test("planned pieces cover the file from the resume point, without gaps or overlap", () => {
    expect(planParts(10, 0, 4)).toEqual([{ start: 0, end: 4 }, { start: 4, end: 8 }, { start: 8, end: 10 }]);
    expect(planParts(10, 6, 4)).toEqual([{ start: 6, end: 10 }]);
    expect(planParts(10, 10, 4)).toEqual([]);
    const parts = planParts(23 * MB + 5, 3 * MB, PART_START_BYTES);
    expect(parts[0].start).toBe(3 * MB);
    expect(parts.at(-1)!.end).toBe(23 * MB + 5);
    for (let index = 1; index < parts.length; index++) expect(parts[index].start).toBe(parts[index - 1].end);
  });

  test("piece size: halved after a failure, doubled after a quick piece, within 1–8 MB", () => {
    expect(PART_START_BYTES).toBe(4 * MB);
    expect(nextPartSize(4 * MB, { ok: false })).toBe(2 * MB);
    expect(nextPartSize(PART_MIN_BYTES, { ok: false })).toBe(PART_MIN_BYTES);
    expect(nextPartSize(4 * MB, { ok: true, elapsedMs: 2_000 })).toBe(8 * MB);
    expect(nextPartSize(8 * MB, { ok: true, elapsedMs: 2_000 })).toBe(PART_MAX_BYTES);
    expect(nextPartSize(4 * MB, { ok: true, elapsedMs: 20_000 })).toBe(4 * MB);
    expect(nextPartSize(4 * MB, { ok: true, elapsedMs: 60_000 })).toBe(2 * MB);
    // The server's own maximum is respected.
    expect(nextPartSize(4 * MB, { ok: true, elapsedMs: 1_000 }, 6 * MB)).toBe(6 * MB);
  });
});

describe("retries", () => {
  test("dropped connections, timeouts, rate limits and gateway errors are retried; answers are not", () => {
    for (const status of [0, 408, 425, 429, 502, 503, 504, 520, 522, 524]) expect(retryableStatus(status)).toBe(true);
    for (const status of [200, 201, 400, 401, 403, 404, 409, 413, 415, 422, 500]) expect(retryableStatus(status)).toBe(false);
  });

  test("backoff doubles with jitter and is capped", () => {
    expect(backoffDelay(1, () => 1)).toBe(1000);
    expect(backoffDelay(2, () => 1)).toBe(2000);
    expect(backoffDelay(3, () => 1)).toBe(4000);
    expect(backoffDelay(3, () => 0)).toBe(2000);
    expect(backoffDelay(20, () => 1)).toBe(BACKOFF_MAX_MS);
    for (let attempt = 1; attempt < 8; attempt++) {
      const delay = backoffDelay(attempt);
      expect(delay).toBeGreaterThanOrEqual(Math.min(BACKOFF_MAX_MS, 1000 * 2 ** (attempt - 1)) / 2);
      expect(delay).toBeLessThanOrEqual(BACKOFF_MAX_MS);
    }
  });

  test("errors say whether trying again can help", () => {
    expect(new UploadError("x", { retryable: true }).retryable).toBe(true);
    expect(new UploadError("x").retryable).toBe(false);
    expect(new UploadError("x", { cancelled: true }).cancelled).toBe(true);
    expect(answerMessage({ message: "Pilih satu file gambar." }, "fallback")).toBe("Pilih satu file gambar.");
    expect(answerMessage({ error: "Terlalu banyak unggahan." }, "fallback")).toBe("Terlalu banyak unggahan.");
    expect(answerMessage({}, "fallback")).toBe("fallback");
    expect(answerMessage(null, "fallback")).toBe("fallback");
  });

  test("progress and fingerprints", () => {
    expect(percent(0, 0)).toBe(0);
    expect(percent(1, 3)).toBe(33);
    expect(percent(5, 3)).toBe(100);
    expect(fingerprint({ name: "a.mp4", size: 10, type: "video/mp4", lastModified: 5 })).toBe("a.mp4|10|video/mp4|5");
    expect(fingerprint({ name: "a.mp4", size: 10, type: "video/mp4" })).not.toBe(fingerprint({ name: "a.mp4", size: 11, type: "video/mp4" }));
  });
});
