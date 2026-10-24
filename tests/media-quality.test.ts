import { describe, expect, test } from "bun:test";
import { rankVideoFormats, resolveVideoExportQuality } from "../packages/media-processing/src/index";

describe("video quality policy", () => {
  test("clamps export settings to supported values", () => {
    expect(resolveVideoExportQuality({ exportQuality: { crf: 2, preset: "ultrafast" } })).toEqual({
      crf: 16,
      preset: "veryfast",
    });
    expect(resolveVideoExportQuality({ exportQuality: { crf: 21.6, preset: "slow" } })).toEqual({
      crf: 22,
      preset: "slow",
    });
  });

  test("ranks formats by resolution before bitrate", () => {
    const ranked = rankVideoFormats([
      { id: "low", width: 640, height: 360, bitrate: 4000 },
      { id: "high", width: 1920, height: 1080, bitrate: 1500 },
      { id: "mid", width: 1280, height: 720, bitrate: 3000 },
    ]);
    expect(ranked.map((format) => format.id)).toEqual(["high", "mid", "low"]);
  });
});
