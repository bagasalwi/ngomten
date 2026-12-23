import { describe, expect, test } from "bun:test";
import { rowAction, rowStatus, sourceLabel, withoutFiles, type ContentRow } from "../apps/web/src/lib/content-row";

/** Konten: one status per content, and a button only while something is left to do (audit A3, D8). */
const NOW = new Date("2026-12-23T05:00:00Z"), zone = "Asia/Jakarta";
const post = (change: object) => ({ published: 0, lastPublishedAt: null, scheduled: 0, nextScheduledAt: null, nextScheduledPlatform: null, failed: 0, platforms: [], manual: [], ...change });
const row = (change: Partial<ContentRow> = {}): ContentRow => ({ stage: "rendered", pipelineStage: "rendered", outputCount: 1, renderedCount: 1, downloads: [{}], downloaded: null, publication: null, mediaPurgedAt: null, ...change });
const taken = (freshness: "current" | "edited" | "rerendered" | "unknown", channel = "web") => ({ freshness, channel });
const read = (change: Partial<ContentRow> = {}, options: object = {}) => { const status = rowStatus(row(change), { now: NOW, timeZone: zone, ...options }); return [status.tone, status.label, status.detail]; };

describe("the status of a content in the list", () => {
  test("what is out, or on its way, comes first", () => {
    const live = post({ published: 2, platforms: ["facebook", "instagram"], lastPublishedAt: "2026-12-23T04:00:00Z" });
    expect(rowStatus(row({ publication: live }), { now: NOW, timeZone: zone })).toEqual({ tone: "success", label: "Tayang", detail: "Facebook, Instagram", short: "FB, IG", title: "Tayang di Facebook, Instagram · 23 Des 11.00" });
    expect(read({ publication: post({ published: 1, platforms: ["tiktok"], manual: ["tiktok"] }) })[2]).toBe("TikTok (manual)");
    // Also when the design was changed since, or its files are gone.
    expect(read({ publication: live, stage: "generated", mediaPurgedAt: "2026-12-23" })[1]).toBe("Tayang");
    expect(read({ publication: post({ scheduled: 1, nextScheduledAt: "2026-12-23T12:00:00Z", nextScheduledPlatform: "instagram" }) })).toEqual(["info", "Terjadwal", "23 Des 19.00 · Instagram"]);
  });
  test("a failure is said, never hidden behind a stage", () => {
    expect(read({ stage: "generated", pipelineStage: "failed", failureReason: "render_failed" })).toEqual(["danger", "Render gagal", ""]);
    expect(read({ stage: "draft", pipelineStage: "failed", failureReason: "ingest_failed" })[1]).toBe("Sumber gagal diimpor");
    expect(read({ publication: post({ failed: 1 }) })).toEqual(["danger", "Gagal tayang", "1 posting gagal"]);
  });
  test("the stage, with what happened to the file", () => {
    expect(read()).toEqual(["success", "Dirender", ""]);
    expect(read({ downloaded: taken("current") })).toEqual(["success", "Dirender", "sudah di-download"]);
    expect(read({ downloaded: taken("current", "manual") })[2]).toBe("ditandai di-download");
    expect(rowStatus(row({ stage: "generated", downloaded: taken("edited") }))).toMatchObject({ label: "Siap render", detail: "versi lama di-download", attention: true });
    expect(read({ stage: "generated", outputCount: 3, renderedCount: 1 })).toEqual(["info", "Siap render", "1 dari 3 dirender"]);
    expect(read({ stage: "draft", isProcessing: true })).toEqual(["neutral", "Draft", "sedang disiapkan"]);
    expect(read({ stage: "generated" }, { rendering: true })).toEqual(["info", "Merender…", ""]);
  });
  test("without its files a content is not Siap render", () => {
    const gone = { stage: "generated", mediaPurgedAt: "2026-12-14", downloads: [] };
    expect(withoutFiles(row(gone))).toBe(true);
    expect(read({ ...gone, downloaded: taken("edited") })).toEqual(["warning", "File dihapus", "versi lama di-download"]);
  });
});

describe("the one button of a row", () => {
  test("Render, or Download of what nobody took yet", () => {
    expect(rowAction(row({ stage: "generated" }))).toBe("render");
    expect(rowAction(row())).toBe("download");
    // Rendered again after the download: the new file is still to be taken.
    expect(rowAction(row({ downloaded: taken("rerendered") }))).toBe("download");
  });
  test("nothing for what is done, or cannot be done", () => {
    expect(rowAction(row({ publication: post({ published: 1 }) }))).toBeNull();
    expect(rowAction(row({ publication: post({ scheduled: 1 }) }))).toBeNull();
    expect(rowAction(row({ downloaded: taken("current") }))).toBeNull();
    expect(rowAction(row({ stage: "draft", outputCount: 1 }))).toBeNull();
    expect(rowAction(row({ stage: "generated", outputCount: 0 }))).toBeNull();
    expect(rowAction(row({ stage: "generated", mediaPurgedAt: "2026-12-14" }))).toBeNull();
    // A post that failed did not go out: the file is still there to take.
    expect(rowAction(row({ publication: post({ failed: 1 }) }))).toBe("download");
  });
});

test("where a content started, in words", () => {
  expect(["x", "tiktok", "upload", "text", "manual", "", null].map(sourceLabel)).toEqual(["Dari X", "Dari TikTok", "Unggahan", "Dari teks", "Dari template", "Tanpa sumber", "Tanpa sumber"]);
});
