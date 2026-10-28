import { describe, expect, test } from "bun:test";
import { buildFactsMessages, buildQuoteTranslateMessages, factsMaterialText, parseFactDrafts, parseQuoteTranslation, suggestFacts, translateQuote } from "../apps/web/src/lib/server/reels-ai";
import { importLinkedMedia, linkedMediaAssetId } from "../apps/worker/src/media-import";
import { MEDIA_LANE_TYPES } from "../apps/worker/src/lanes";
import { validateReelsDesign, REELS_DESIGN_DEFAULTS } from "../packages/template-engine/src";

describe("Saran terjemahan (one quote line)", () => {
  test("the prompt carries the line and its language and asks for JSON", () => {
    const [system, user] = buildQuoteTranslateMessages("明日この街が消えても", "ja");
    expect(system.content).toContain("Bahasa Indonesia");
    expect(user.content).toContain('"明日この街が消えても"');
    expect(user.content).toContain("bahasa asal: ja");
    expect(user.content).toContain('{"t":"..."}');
  });
  test("parses the reply; a decline, an empty or an unchanged line is no translation", () => {
    expect(parseQuoteTranslation('```json\n{"t": "Kalau besok  kota ini hilang"}\n```', "x")).toBe("Kalau besok kota ini hilang");
    expect(parseQuoteTranslation('{"translation":"Halo"}', "x")).toBe("Halo");
    expect(parseQuoteTranslation("Maaf, saya tidak bisa membantu.", "x")).toBeNull();
    expect(parseQuoteTranslation('{"t":""}', "x")).toBeNull();
    expect(parseQuoteTranslation('{"t":"Halo"}', "Halo")).toBeNull();
    expect(parseQuoteTranslation(null, "x")).toBeNull();
  });
  test("without AI or with a decline: a plain Indonesian message", async () => {
    expect(await translateQuote("Hola", undefined, null)).toEqual({ translation: null, message: "AI belum diatur. Ketik terjemahannya sendiri." });
    expect(await translateQuote("Hola", "es", async () => "I can't help with that.")).toEqual({ translation: null, message: "AI tidak memberi terjemahan untuk baris ini. Ketik terjemahannya sendiri." });
    expect(await translateQuote("Hola", "es", async () => '{"t":"Halo"}')).toEqual({ translation: "Halo" });
  });
});

describe("Saran AI (fact drafts)", () => {
  const material = { title: "Kota Senja — trailer kedua", sourceText: "Studio merilis trailer kedua.", caption: { headline: "Trailer baru", body: "Latar kota digambar dari foto." }, metadata: ["Studio: Studio Contoh"], transcript: "明日この街が消えても" };
  test("the material block from the content's own sources only", () => {
    const text = factsMaterialText(material);
    expect(text).toContain("Judul konten: Kota Senja — trailer kedua");
    expect(text).toContain("Metadata terverifikasi:\nStudio: Studio Contoh");
    expect(text).toContain("Ucapan di video:\n明日この街が消えても");
    expect(factsMaterialText({})).toBe("");
    const [, user] = buildFactsMessages(text);
    expect(user.content).toContain("HANYA dari BAHAN");
    expect(user.content).toContain("Jangan menulis sumber");
  });
  test("drafts: titled, trimmed, marked, never with a source (even when the AI writes one)", () => {
    const drafts = parseFactDrafts('[{"title":"Latar dari foto","body":"Tim memotret kota.","source":"Wikipedia"},{"title":"","body":"tanpa judul"},{"title":"' + "x".repeat(200) + '","body":"b"}]');
    expect(drafts).toHaveLength(2);
    expect(drafts[0]).toEqual({ title: "Latar dari foto", body: "Tim memotret kota.", source: "", seconds: null, draft: true });
    expect(drafts[1].title).toHaveLength(120);
    expect(parseFactDrafts("Maaf.")).toEqual([]);
    // Drafts are valid facts but block the render until checked and sourced.
    const config = { ...REELS_DESIGN_DEFAULTS.facts, facts: drafts };
    expect(validateReelsDesign(config)).toBeNull();
    expect(validateReelsDesign(config, { forRender: true })).toBe("Fakta #1 belum punya sumber. Isi sumbernya sebelum render.");
  });
  test("no material, no AI, or nothing found: a message and no drafts", async () => {
    expect((await suggestFacts({}, async () => "[]")).message).toContain("Belum ada bahan");
    expect((await suggestFacts(material, null)).message).toBe("AI belum diatur. Tulis faktanya sendiri.");
    expect(await suggestFacts(material, async () => "[]")).toEqual({ drafts: [], message: "AI tidak menemukan fakta yang bisa dipastikan dari bahan konten ini. Tulis faktanya sendiri." });
    expect((await suggestFacts(material, async () => '[{"title":"A","body":"B"}]')).drafts).toHaveLength(1);
  });
});

describe("media.import (second video link)", () => {
  const url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  function fakeDeps(existing = false) {
    const calls: Record<string, any[]> = { download: [], put: [], insert: [], cleanup: [] };
    return {
      calls,
      deps: {
        download: async (link: string) => { calls.download.push(link); return { cleanup: async () => { calls.cleanup.push(true); }, media: [{ filePath: "/tmp/x/source.mp4", size: 1234, filename: "video-abc-1.mp4", contentType: "video/mp4", width: 1920, height: 1080, duration: 42, metadata: { provider: "yt-dlp", sourceUrl: link } }] }; },
        putFile: async (key: string, file: string, type: string) => { calls.put.push([key, file, type]); },
        contentExists: async (id: string) => id === "cnt_1",
        assetExists: async () => existing,
        insertAsset: async (asset: Record<string, unknown>) => { calls.insert.push(asset); },
      },
    };
  }
  test("downloads with the import path and stores a source video under an id from the link", async () => {
    const { calls, deps } = fakeDeps();
    const result = await importLinkedMedia({ contentId: "cnt_1", url, requestedBy: "usr_1" }, deps);
    expect(result).toEqual({ assetId: linkedMediaAssetId("cnt_1", url), created: true });
    expect(result.assetId).toMatch(/^ast_link_cnt_1_[0-9a-f]{16}$/);
    expect(calls.download).toEqual([url]);
    expect(calls.put[0][0]).toContain("cnt_1");
    expect(calls.insert[0]).toMatchObject({ id: result.assetId, contentId: "cnt_1", role: "source", type: "video", width: 1920, height: 1080, duration: 42, metadata: { importedFrom: url, importedFor: "secondary", importedBy: "usr_1" } });
    expect(calls.cleanup).toEqual([true]);
  });
  test("the same link twice is a no-op; a missing content fails", async () => {
    const again = fakeDeps(true);
    expect(await importLinkedMedia({ contentId: "cnt_1", url }, again.deps)).toEqual({ assetId: linkedMediaAssetId("cnt_1", url), created: false });
    expect(again.calls.download).toEqual([]);
    await expect(importLinkedMedia({ contentId: "cnt_x", url }, fakeDeps().deps)).rejects.toThrow("not found");
  });
  test("a failed store still cleans the download up", async () => {
    const { calls, deps } = fakeDeps();
    await expect(importLinkedMedia({ contentId: "cnt_1", url }, { ...deps, putFile: async () => { throw new Error("disk full"); } })).rejects.toThrow("disk full");
    expect(calls.cleanup).toEqual([true]);
  });
  test("runs in the media lane, beside transcription", () => {
    expect(MEDIA_LANE_TYPES).toEqual(expect.arrayContaining(["media.transcribe", "media.import"]));
  });
});
