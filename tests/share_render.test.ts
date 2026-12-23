import { describe, expect, test } from "bun:test";
import { formatPublicationTime, isManualPublication, publicationBadge, publicationState, summarizePublications, summarizeRows } from "../apps/web/src/lib/publication-summary";
import {
  buildShareFiles, canShareFileTypes, fetchShareFiles, isAppleWebKit, shareDataFor, shareFailure, shareStem, shouldShareAtOnce,
} from "../apps/web/src/lib/share-render";

const NOW = new Date("2026-10-28T13:00:00Z"); // 20.00 WIB
const at = (iso: string) => new Date(iso);

describe("publication summary text", () => {
  test("manual marks say so in Konten's Publikasi column", () => {
    const map = summarizePublications([
      { contentId: "a", platform: "instagram", status: "published", scheduledAt: null, publishedAt: at("2026-10-28T12:40:00Z"), settings: JSON.stringify({ manual: true }) },
      { contentId: "a", platform: "tiktok", status: "published", scheduledAt: null, publishedAt: at("2026-10-27T10:00:00Z"), settings: null },
      { contentId: "b", platform: "instagram", status: "published", scheduledAt: null, publishedAt: at("2026-10-01T10:00:00Z"), settings: { manual: true } },
      { contentId: "b", platform: "instagram", status: "published", scheduledAt: null, publishedAt: at("2026-10-02T10:00:00Z"), settings: {} },
    ]);
    expect(map.get("a")).toMatchObject({ published: 2, platforms: ["instagram", "tiktok"], manual: ["instagram"] });
    // Instagram also went out from Ngomten: no "(manual)".
    expect(map.get("b")?.manual).toEqual([]);
    expect(publicationState(map.get("a"), NOW)).toEqual({ tone: "success", label: "Tayang", detail: "Instagram (manual), TikTok · 28 Okt 19.40" });
    expect(publicationState(null, NOW)).toBeNull();
  });

  test("the editor's badge: posted today, scheduled, failed", () => {
    const posted = summarizeRows([{ platform: "instagram", status: "published", scheduledAt: null, publishedAt: at("2026-10-28T12:40:00Z"), settings: { manual: true } }]);
    expect(publicationBadge(posted, NOW)).toMatchObject({ tone: "success", label: "Tayang di Instagram (manual)", title: "Terakhir tayang 19.40" });
    const yesterday = summarizeRows([{ platform: "tiktok", status: "published", scheduledAt: null, publishedAt: at("2026-10-27T03:05:00Z") }]);
    expect(publicationBadge(yesterday, NOW)).toMatchObject({ label: "Tayang di TikTok", short: "Tayang di TikTok", title: "Terakhir tayang 27 Okt 10.05" });
    const scheduled = summarizeRows([
      { platform: "tiktok", status: "queued", scheduledAt: at("2026-10-29T12:00:00Z"), publishedAt: null },
      { platform: "instagram", status: "queued", scheduledAt: at("2026-10-28T12:00:00Z"), publishedAt: null },
    ]);
    expect(publicationBadge(scheduled, NOW)?.label).toBe("Terjadwal 19.00 · Instagram");
    expect(publicationBadge(summarizeRows([{ platform: "instagram", status: "failed", scheduledAt: null, publishedAt: null }]), NOW)).toMatchObject({ tone: "danger", label: "Gagal tayang" });
    expect(publicationBadge(summarizeRows([]), NOW)).toBeNull();
  });

  test("times in WIB, the year only when it is not this year", () => {
    expect(formatPublicationTime("2026-10-28T12:40:00Z", NOW, { today: true })).toBe("19.40");
    expect(formatPublicationTime("2026-10-28T12:40:00Z", NOW)).toBe("28 Okt 19.40");
    expect(formatPublicationTime("2025-12-31T17:30:00Z", NOW)).toBe("1 Jan 00.30");
    expect(formatPublicationTime("2025-12-30T10:00:00Z", NOW)).toBe("30 Des 2025 17.00");
    expect(isManualPublication({ settings: "not json" })).toBe(false);
  });
});

describe("share file list", () => {
  const page = (n: number) => ({ storageKey: `renders/o/slide-${n}.png`, mimeType: "image/png", type: "image" });

  test("carousel pages in order, named like downloads; one image without a number", () => {
    const stem = shareStem("Frieren: Season 2?", "Instagram Carousel", "carousel");
    expect(stem).toBe("Frieren Season 2 - Instagram Carousel");
    const files = buildShareFiles({ kind: "carousel", stem, files: [page(1), page(2)] });
    expect(files.map((file) => [file.name, file.type, file.role])).toEqual([
      ["Frieren Season 2 - Instagram Carousel 01.png", "image/png", "page"],
      ["Frieren Season 2 - Instagram Carousel 02.png", "image/png", "page"],
    ]);
    expect(files[0].url).toBe("/api/storage/renders/o/slide-1.png");
    expect(files[0].downloadUrl).toBe(`/api/storage/renders/o/slide-1.png?download=1&filename=${encodeURIComponent("Frieren Season 2 - Instagram Carousel 01.png")}`);
    expect(buildShareFiles({ kind: "image", stem: "Kutipan", files: [{ storageKey: "r/a.jpg", mimeType: "image/jpeg" }] }).map((file) => file.name)).toEqual(["Kutipan.jpg"]);
  });

  test("a video alone unless its cover is asked for", () => {
    const video = { storageKey: "r/v.mp4", mimeType: "video/mp4", type: "video" };
    const cover = { storageKey: "r/c.jpg", mimeType: "image/jpeg", type: "image" };
    expect(buildShareFiles({ kind: "video", stem: "Reel", files: [video], cover }).map((file) => file.name)).toEqual(["Reel.mp4"]);
    expect(buildShareFiles({ kind: "video", stem: "Reel", files: [video], cover, includeCover: true }).map((file) => [file.name, file.role])).toEqual([["Reel.mp4", "video"], ["Reel - cover.jpg", "cover"]]);
    expect(buildShareFiles({ kind: "video", stem: "Reel", files: [] })).toEqual([]);
  });
});

describe("share or download", () => {
  const png = new File(["x"], "a.png", { type: "image/png" });

  test("the caption rides along as text except on Apple's WebKit (it would hide Save to Photos)", () => {
    expect(shareDataFor([png], " Caption ", false)).toEqual({ files: [png], text: "Caption" });
    expect(shareDataFor([png], "Caption", true)).toEqual({ files: [png] });
    expect(shareDataFor([png], "  ", false)).toEqual({ files: [png] });
    expect(isAppleWebKit({ vendor: "Apple Computer, Inc.", userAgent: "Mozilla/5.0 (iPhone)" })).toBe(true);
    expect(isAppleWebKit({ vendor: "Google Inc.", userAgent: "Mozilla/5.0 (Linux; Android 14)" })).toBe(false);
  });

  test("file sharing is checked with stand-ins; no canShare means download", () => {
    const seen: string[] = [];
    const nav = { canShare: (data?: ShareData) => { seen.push(...(data?.files || []).map((file) => file.type)); return true; } };
    expect(canShareFileTypes(nav, ["image/png", "image/png", "video/mp4"])).toBe(true);
    expect(seen).toEqual(["image/png", "video/mp4"]);
    expect(canShareFileTypes({}, ["image/png"])).toBe(false);
    expect(canShareFileTypes({ canShare: () => { throw new TypeError("no"); } }, ["image/png"])).toBe(false);
    expect(canShareFileTypes(nav, [])).toBe(false);
  });

  test("after a failed share: closed sheet, one more tap, or download", () => {
    const named = (name: string) => Object.assign(new Error(name), { name });
    expect(shareFailure(named("AbortError"), false)).toBe("cancelled");
    expect(shareFailure(named("NotAllowedError"), false)).toBe("tap-again");
    expect(shareFailure(named("NotAllowedError"), true)).toBe("download");
    expect(shareFailure(new TypeError("too many files"), true)).toBe("download");
    expect(shouldShareAtOnce("carousel", false, 900)).toBe(true);
    expect(shouldShareAtOnce("carousel", false, 4000)).toBe(false);
    expect(shouldShareAtOnce("video", true, 500)).toBe(false);
    expect(shouldShareAtOnce("video", false, 500)).toBe(true);
  });

  test("fetching reports byte progress and can be cancelled", async () => {
    const body = (bytes: number) => new Response(new Uint8Array(bytes), { headers: { "content-length": String(bytes) } });
    const fetcher = (async (url: string) => body(url.endsWith("1.png") ? 300 : 100)) as unknown as typeof fetch;
    const steps: number[] = [];
    const list = buildShareFiles({ kind: "carousel", stem: "C", files: [1, 2].map((n) => ({ storageKey: `s/${n}.png`, mimeType: "image/png" })) });
    const files = await fetchShareFiles(list, { fetcher, onProgress: (progress) => { steps.push(progress.fraction); expect(progress.byBytes).toBe(true); expect(progress.total).toBe(400); } });
    expect(files.map((file) => [file.name, file.size, file.type])).toEqual([["C 01.png", 300, "image/png"], ["C 02.png", 100, "image/png"]]);
    expect(steps[0]).toBe(0);
    expect(steps.at(-1)).toBe(1);

    const controller = new AbortController();
    const slow = ((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
    })) as unknown as typeof fetch;
    const pending = fetchShareFiles(list, { fetcher: slow, signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });

  test("without lengths, progress counts files; a failed file fails the whole set", async () => {
    const stream = () => new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(3)); controller.close(); } });
    const fetcher = (async () => new Response(stream())) as unknown as typeof fetch;
    const list = buildShareFiles({ kind: "carousel", stem: "C", files: [1, 2].map((n) => ({ storageKey: `s/${n}.png`, mimeType: "image/png" })) });
    const last: Array<{ loaded: number; total: number; byBytes: boolean }> = [];
    await fetchShareFiles(list, { fetcher, onProgress: (progress) => last.push(progress) });
    expect(last.at(-1)).toMatchObject({ loaded: 2, total: 2, byBytes: false });
    const missing = (async () => new Response("no", { status: 404 })) as unknown as typeof fetch;
    await expect(fetchShareFiles(list, { fetcher: missing })).rejects.toThrow("HTTP 404");
  });
});
