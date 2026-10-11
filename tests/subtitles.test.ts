import { describe, expect, test } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  appendFinalVideoFilter,
  applySubtitles,
  sanitizeSubtitleLines,
  sanitizeSubtitleStyle,
  subtitleLinesForOutput,
  withSubtitleFilter,
} from "../apps/video-renderer/src/subtitles";
import { BUNDLED_LIBASS_FONTS_DIR, getLibassFontsDir } from "../apps/video-renderer/src/libass-fonts";
import { reelsCardFfmpegArgs } from "../apps/video-renderer/src/reels-card";
import { editorialVideoFilter, REELS_CARD_DEFAULTS } from "../packages/template-engine/src/index";
import { handleMediaTranscribe, type TranscribeDeps, type TranscriptWrite } from "../apps/worker/src/transcribe";

const lines = [
  { start: 1, end: 2.5, text: "Halo semua", words: [{ text: "Halo", start: 1, end: 1.4 }, { text: "semua", start: 1.5, end: 2.4 }] },
  { start: 3, end: 4, text: "Sampai jumpa" },
];

describe("subtitle render hook", () => {
  test("routes the final [out] label through the ASS filter", () => {
    expect(appendFinalVideoFilter("[0:v][1:v]overlay=0:0[out]", "ass='/tmp/s.ass'")).toBe("[0:v][1:v]overlay=0:0[presub];[presub]ass='/tmp/s.ass'[out]");
    expect(() => appendFinalVideoFilter("[0:v]null[v]", "ass=x")).toThrow();
    const args = ["-y", "-filter_complex_threads", "1", "-i", "in.mp4", "-filter_complex", "[0:v]scale=1080:1920[out]", "-map", "[out]", "out.mp4"];
    const next = withSubtitleFilter(args, "ass='/tmp/s.ass'");
    expect(next[6]).toBe("[0:v]scale=1080:1920[presub];[presub]ass='/tmp/s.ass'[out]");
    expect(next.filter((_, i) => i !== 6)).toEqual(args.filter((_, i) => i !== 6));
    expect(args[6]).toBe("[0:v]scale=1080:1920[out]");
  });

  test("works for reels card and pop culture graphs", () => {
    const reels = reelsCardFfmpegArgs("in.mp4", true, "logo.png", "card.png", "out.mp4", { ...REELS_CARD_DEFAULTS } as any, 10, 20, "medium");
    const reelsGraph = withSubtitleFilter(reels, "ass='/t/s.ass'")[reels.indexOf("-filter_complex") + 1];
    expect(reelsGraph.endsWith("[presub];[presub]ass='/t/s.ass'[out]")).toBe(true);
    expect(appendFinalVideoFilter(editorialVideoFilter("pop-culture-spotlight", false), "ass=x").endsWith("[presub];[presub]ass=x[out]")).toBe(true);
  });

  test("writes the ASS file and appends ass=…:fontsdir=… when enabled", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "subtitle-hook-"));
    try {
      const args = ["-i", "in.mp4", "-filter_complex", "[0:v]null[out]", "-map", "[out]", "out.mp4"];
      const config = { subtitles: { enabled: true, offsetSeconds: 0.5, karaoke: true, style: { fontSize: 60, position: "top", textColor: "#FFEE00", fontFamily: "Inter;evil" } } };
      const next = await applySubtitles(args, config, { tmpDir, width: 1080, height: 1920, contentId: "c1", assetId: "a1", loadTranscriptLines: async () => lines });
      const assPath = path.join(tmpDir, "subtitles.ass");
      expect(next[3]).toBe(`[0:v]null[presub];[presub]ass='${assPath}':fontsdir='${BUNDLED_LIBASS_FONTS_DIR}'[out]`);
      const doc = await fs.readFile(assPath, "utf8");
      expect(doc).toContain("PlayResY: 1920");
      expect(doc).toContain("Style: Default,Inter,60,"); // invalid font family ignored
      expect(doc).toContain("Dialogue: 0,0:00:01.50,0:00:03.00,Default,,0,0,0,,{\\kf40}Halo {\\k10}{\\kf90}semua");
      // Lines without word timings fill as a whole (foundation karaoke behaviour).
      expect(doc).toContain("Dialogue: 0,0:00:03.50,0:00:04.50,Default,,0,0,0,,{\\kf100}Sampai jumpa");
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  test("leaves args untouched when disabled or without lines; edited lines win over the transcript", async () => {
    const args = ["-filter_complex", "[0:v]null[out]"];
    const ctx = { tmpDir: os.tmpdir(), width: 1080, height: 1920, contentId: "c1", loadTranscriptLines: async () => lines };
    expect(await applySubtitles(args, {}, ctx)).toBe(args);
    expect(await applySubtitles(args, { subtitles: { enabled: false, lines } }, ctx)).toBe(args);
    expect(await applySubtitles(args, { subtitles: { enabled: true } }, { ...ctx, loadTranscriptLines: async () => null })).toBe(args);
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "subtitle-hook-"));
    try {
      await applySubtitles(args, { subtitles: { enabled: true, lines: [{ start: 0, end: 1, text: "Edited" }] } }, { ...ctx, tmpDir });
      const doc = await fs.readFile(path.join(tmpDir, "subtitles.ass"), "utf8");
      expect(doc).toContain(",Edited");
      expect(doc).not.toContain("Halo");
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  test("sanitizes untrusted config", () => {
    expect(sanitizeSubtitleLines([{ start: 2, end: 1, text: "bad" }, { start: "x", end: 1, text: "ok" }, { start: 0, end: 1 }, null])).toEqual([{ start: 0, end: 1, text: "ok" }]);
    expect(sanitizeSubtitleStyle({ fontSize: 999, position: "left", textColor: "red", box: true, boxOpacity: 3 })).toEqual({ fontSize: 160, box: true, boxOpacity: 1 });
    expect(subtitleLinesForOutput([{ start: 0.2, end: 1, text: "a" }, { start: 2, end: 3, text: "b" }], -0.5).map(l => [l.start, l.end])).toEqual([[0, 0.5], [1.5, 2.5]]);
  });

  test("libass fonts directory ships Inter TTFs with the OFL", async () => {
    const dir = await getLibassFontsDir();
    expect(dir).toBe(BUNDLED_LIBASS_FONTS_DIR);
    const files = await fs.readdir(dir!);
    expect(files).toContain("Inter-Bold.ttf");
    expect(files).toContain("Inter-Regular.ttf");
    expect(files).toContain("Inter-LICENSE.txt");
  });
});

function memoryDeps(overrides: Partial<TranscribeDeps> = {}) {
  const rows = new Map<string, any>();
  const writes: TranscriptWrite[] = [];
  const deps: TranscribeDeps = {
    findAsset: async (contentId, assetId) => (assetId === "missing" ? null : { id: assetId || "ast_src", contentId, type: "video", role: "source", storageKey: "content/x.mp4" }),
    getTranscript: async id => rows.get(id) ?? null,
    upsertTranscript: async (id, base, values) => {
      writes.push(values);
      rows.set(id, { ...(rows.get(id) || { id, ...base }), ...values });
    },
    materialize: async () => ({ filePath: "/tmp/x.mp4", cleanup: async () => {} }),
    transcribe: async () => ({ kind: "speech", provider: "whisper-local", model: "small", language: "ja", lines }),
    ...overrides,
  };
  return { deps, rows, writes };
}

describe("media.transcribe handler", () => {
  test("pending → ready, then idempotent unless forced or another language is asked", async () => {
    const { deps, rows, writes } = memoryDeps();
    expect(await handleMediaTranscribe({ contentId: "cnt_1" }, deps)).toBe("ready");
    expect(writes.map(w => w.status)).toEqual(["pending", "ready"]);
    expect(rows.get("trs_speech_ast_src")).toMatchObject({ status: "ready", contentId: "cnt_1", assetId: "ast_src", kind: "speech", language: "ja", provider: "whisper-local", model: "small" });
    expect(rows.get("trs_speech_ast_src").lines).toHaveLength(2);
    expect(await handleMediaTranscribe({ contentId: "cnt_1" }, deps)).toBe("skipped");
    expect(await handleMediaTranscribe({ contentId: "cnt_1", language: "ja" }, deps)).toBe("skipped");
    expect(await handleMediaTranscribe({ contentId: "cnt_1", language: "id" }, deps)).toBe("ready");
    expect(await handleMediaTranscribe({ contentId: "cnt_1", force: true }, deps)).toBe("ready");
  });

  test("records failures on the row and rethrows so the job is retried", async () => {
    const { deps, rows } = memoryDeps({ transcribe: async () => { throw new Error("Media ini tidak memiliki trek audio untuk ditranskripsi."); } });
    await expect(handleMediaTranscribe({ contentId: "cnt_1", assetId: "ast_v" }, deps)).rejects.toThrow("trek audio");
    expect(rows.get("trs_speech_ast_v")).toMatchObject({ status: "failed", error: "Media ini tidak memiliki trek audio untuk ditranskripsi." });
    await expect(handleMediaTranscribe({ contentId: "cnt_1", assetId: "missing" }, deps)).rejects.toThrow("Media tidak ditemukan");
    await expect(handleMediaTranscribe({} as any, deps)).rejects.toThrow("contentId");
  });
});
