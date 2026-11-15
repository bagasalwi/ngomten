import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { clockLabel, playbackLabel } from "../apps/web/src/lib/playback-time";

describe("the editor's clock", () => {
  test("seconds read as minutes, seconds and tenths, with a comma", () => {
    expect(clockLabel(0)).toBe("0:00,0");
    expect(clockLabel(4.2)).toBe("0:04,2");
    expect(clockLabel(12.34)).toBe("0:12,3");
    expect(clockLabel(65)).toBe("1:05,0");
    expect(clockLabel(600.5)).toBe("10:00,5");
  });

  test("a tenth never rounds up into the next second's place wrongly", () => {
    expect(clockLabel(59.96)).toBe("1:00,0");
    expect(clockLabel(9.99)).toBe("0:10,0");
  });

  test("a time that is not a number, or below zero, reads as the start", () => {
    expect(clockLabel(Number.NaN)).toBe("0:00,0");
    expect(clockLabel(-3)).toBe("0:00,0");
    expect(clockLabel(Number.POSITIVE_INFINITY)).toBe("0:00,0");
  });

  test("the bar shows where the video is and how long it is", () => {
    expect(playbackLabel(4.2, 31)).toBe("0:04,2 / 0:31,0");
    expect(playbackLabel(40, 31)).toBe("0:31,0 / 0:31,0");
  });
});

describe("one playback bar", () => {
  const dir = path.join(import.meta.dir, "../apps/web/src/lib/components");
  const files = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(path.join(folder, entry.name)) : entry.name.endsWith(".svelte") ? [path.join(folder, entry.name)] : []);

  test("only the shared component draws the position slider", () => {
    const drawing = files(dir).filter((file) => readFileSync(file, "utf8").includes("playback-bar__range")).map((file) => path.basename(file));
    expect(drawing).toEqual(["PlaybackBar.svelte"]);
  });

  test("every reel preview with playback uses it", () => {
    for (const name of ["ReelsCardPreview", "HighlightPreview", "MusicLayoutPreview", "MusicLyricsPreview", "ReelsDesignPreview", "CleanReelPreview", "builder/LayersReelPreview", "CanvaEditor"]) {
      expect(readFileSync(path.join(dir, `${name}.svelte`), "utf8")).toContain("<PlaybackBar");
    }
  });

  test("the bar keeps what the keyboard shortcuts look for", () => {
    const source = readFileSync(path.join(dir, "PlaybackBar.svelte"), "utf8");
    expect(source).toContain('aria-label={playing ? "Pause" : "Putar Video"}');
    expect(source).toContain('aria-label="Posisi playback"');
    expect(source).toContain("oninput=");
  });
});
