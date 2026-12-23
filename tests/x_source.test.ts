import { describe, expect, it } from "bun:test";
import { missingXMedia } from "../apps/worker/src/source-gate";
import { SourceUnavailableError, XSourceAdapter } from "../packages/source-adapters/src";

function withFetch(answer: () => Response) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => answer()) as unknown as typeof fetch;
  return () => { globalThis.fetch = realFetch; };
}

describe("XSourceAdapter", () => {
  const adapter = new XSourceAdapter();

  it("reads the post's text and media from fxtwitter", async () => {
    const restore = withFetch(() => new Response(JSON.stringify({ tweet: { text: "Trailer baru", author: { name: "Nintendo", screen_name: "Nintendo" }, media: { videos: [{ url: "https://video.twimg.com/a.mp4", width: 1280, height: 720, duration: 30 }] } } }), { status: 200 }));
    try {
      const result = await adapter.fetch("https://x.com/Nintendo/status/1234567890");
      expect(result.platform).toBe("x");
      expect(result.externalId).toBe("1234567890");
      expect(result.text).toBe("Trailer baru");
      expect(result.media).toEqual([{ url: "https://video.twimg.com/a.mp4", type: "video", width: 1280, height: 720, duration: 30 }]);
    } finally { restore(); }
  });

  // A post that could not be read used to come back as a stock photo with made-up text.
  it("throws instead of making up a post when X cannot be read", async () => {
    const restore = withFetch(() => new Response(JSON.stringify({ code: 404, message: "NOT_FOUND", tweet: null }), { status: 404 }));
    try {
      const failure = await adapter.fetch("https://x.com/CHAINSAWMAN_PR/status/2134491329862537594").catch((error) => error);
      expect(failure).toBeInstanceOf(SourceUnavailableError);
      expect(failure.status).toBe(404);
      expect(failure.message).toContain("tidak bisa dibuka");
    } finally { restore(); }
  });

  // fxtwitter v1 answered 404 for the CHAINSAWMAN_PR trailer while v2 served it with its video.
  it("falls back to fxtwitter's v2 conversation when v1 answers 404", async () => {
    const realFetch = globalThis.fetch;
    const asked: string[] = [];
    globalThis.fetch = (async (input: any) => {
      const url = String(input);
      asked.push(url);
      if (url.includes("/2/conversation/")) return new Response(JSON.stringify({ code: 200, status: { text: "TVアニメ『チェンソーマン 刺客篇』", reposts: 12, author: { name: "Chainsaw Man PR", screen_name: "CHAINSAWMAN_PR" }, media: { videos: [{ url: "https://video.twimg.com/b.mp4", width: 1920, height: 1080, duration: 106.7 }] } } }), { status: 200 });
      return new Response(JSON.stringify({ code: 404, message: "NOT_FOUND", tweet: null }), { status: 404 });
    }) as unknown as typeof fetch;
    try {
      const result = await adapter.fetch("https://x.com/CHAINSAWMAN_PR/status/2134491329862537594");
      expect(asked).toEqual(["https://api.fxtwitter.com/CHAINSAWMAN_PR/status/2134491329862537594", "https://api.fxtwitter.com/2/conversation/2134491329862537594"]);
      expect(result.text).toBe("TVアニメ『チェンソーマン 刺客篇』");
      expect(result.author?.username).toBe("CHAINSAWMAN_PR");
      expect(result.metadata?.retweets).toBe(12);
      expect(result.media).toEqual([{ url: "https://video.twimg.com/b.mp4", type: "video", width: 1920, height: 1080, duration: 106.7 }]);
    } finally { globalThis.fetch = realFetch; }
  });

  it("gives no stand-in picture for a post without media or avatar", async () => {
    const restore = withFetch(() => new Response(JSON.stringify({ tweet: { text: "Teks saja", author: { name: "A", screen_name: "a" } } }), { status: 200 }));
    try {
      expect((await adapter.fetch("https://x.com/a/status/1")).media).toEqual([]);
    } finally { restore(); }
  });
});

// 20 Dec 2026: an X link without usable media stops and asks ("Apa isi kontennya?") instead of
// becoming an image post from a stock photo or from the post's photos alone.
describe("missingXMedia", () => {
  it("asks when the post could not be read and nothing was downloaded", () => {
    expect(missingXMedia({ unreadable: "Post X ini tidak bisa dibuka dari server.", downloaded: [], listed: [] })).toBe("Post X ini tidak bisa dibuka dari server.");
  });

  it("asks when a read post has no video or photo", () => {
    expect(missingXMedia({ unreadable: null, downloaded: [], listed: [] })).toBe("Post X ini tidak berisi video atau foto.");
  });

  it("asks when the post's video did not download but its photos did", () => {
    expect(missingXMedia({ unreadable: null, downloaded: [{ type: "image" }], listed: [{ type: "video" }, { type: "image" }] })).toBe("Video di post X ini tidak bisa di-download dari server.");
  });

  it("goes ahead with a downloaded video, even when the post could not be read", () => {
    expect(missingXMedia({ unreadable: "Post X ini tidak bisa dibuka dari server.", downloaded: [{ type: "video" }], listed: [] })).toBeNull();
    expect(missingXMedia({ unreadable: null, downloaded: [{ type: "video" }], listed: [{ type: "video" }] })).toBeNull();
  });

  it("goes ahead with a photo post, and with the post's listed media when the direct download got nothing", () => {
    expect(missingXMedia({ unreadable: null, downloaded: [{ type: "image" }], listed: [{ type: "image" }] })).toBeNull();
    expect(missingXMedia({ unreadable: null, downloaded: [], listed: [{ type: "video" }] })).toBeNull();
  });
});
