/**
 * "Cari gambar" on the server (12 Nov 2026): the search words the AI writes, the search itself, and
 * the download of the picked picture. No network: the AI, the search engine and the picture's
 * host are stubs.
 */
import { describe, expect, test } from "bun:test";
import {
  buildImageQueryMessages, downloadWebImage, parseImageQuery, searchWebImages, suggestImageQuery,
  WEB_IMAGE_MAX_BYTES, WebImageError,
} from "../apps/web/src/lib/server/image-search";

const MATERIAL = {
  title: "Batman Pernah **Kehilangan Tangan Kanannya** Di Gotham Yang Tidak Mengenal Batman",
  subtitle: "Via : Comic Batman #134 (published in 2023)",
  contentTitle: "Batman #134: Bruce Wayne Kehilangan Tangan Kanannya",
  context: "Kalian tau nggak, Batman pernah kehilangan tangannya? Di komik Batman #134 (2023) karya Chip Zdarsky…",
  caption: "Bruce Wayne terlempar ke Gotham di semesta lain dan berhadapan dengan Ghost-Breaker.",
};

describe("kata kunci dari AI", () => {
  test("the AI gets the page's title, its Via line and the caption, and is asked for one English query", () => {
    const messages = buildImageQueryMessages(MATERIAL);
    const text = messages.map((message) => message.content).join("\n");
    expect(messages[0].role).toBe("system");
    expect(text).toContain("Batman Pernah Kehilangan Tangan Kanannya Di Gotham");
    expect(text).not.toContain("**");
    expect(text).toContain("Comic Batman #134 (published in 2023)");
    expect(text).toContain("Ghost-Breaker");
    expect(text).toContain('{"query"');
  });

  test("its answer is read as one line of search words", () => {
    expect(parseImageQuery('{"query":"Batman #134 2023 Bruce Wayne loses hand Ghost-Breaker comic panel"}')).toBe("Batman #134 2023 Bruce Wayne loses hand Ghost-Breaker comic panel");
    expect(parseImageQuery('```json\n{ "query": "  \\"Fear Itself\\" #7   Iron Man uru armor\\n panel " }\n```')).toBe("Fear Itself #7 Iron Man uru armor panel");
    expect(parseImageQuery("Tentu! Ini kuerinya.")).toBe("");
    expect(parseImageQuery('{"query":""}')).toBe("");
    expect(parseImageQuery(null)).toBe("");
    expect(parseImageQuery(`{"query":"${"a ".repeat(300)}"}`).length).toBeLessThanOrEqual(200);
  });

  test("the AI's query is used; without an AI or an answer, the title and Via line are", async () => {
    expect(await suggestImageQuery(MATERIAL, async () => '{"query":"Batman #134 Bruce Wayne loses hand comic panel"}')).toEqual({ query: "Batman #134 Bruce Wayne loses hand comic panel", byAI: true });
    const plain = { query: "Batman #134 2023 Batman Pernah Kehilangan Tangan Kanannya Di Gotham Yang Tidak Mengenal Batman", byAI: false };
    expect(await suggestImageQuery(MATERIAL, null)).toEqual(plain);
    expect(await suggestImageQuery(MATERIAL, async () => null)).toEqual(plain);
    expect(await suggestImageQuery(MATERIAL, async () => { throw new Error("busy"); })).toEqual(plain);
    // A page with no title yet: the content's name.
    expect(await suggestImageQuery({ contentTitle: "Levi Ackerman Akhirnya Menangis" }, null)).toEqual({ query: "Levi Ackerman Akhirnya Menangis", byAI: false });
  });
});

describe("pencarian", () => {
  test("asks the search engine for pictures with descriptions and reads its answer", async () => {
    let sent: any;
    const fetchImpl = (async (url: string, init: any) => {
      sent = { url, headers: init.headers, body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ images: [{ url: "https://i.redd.it/a.jpg", description: "Iron Man in Uru armor." }], results: [] }), { status: 200 });
    }) as unknown as typeof fetch;
    const images = await searchWebImages("Fear Itself #7 Iron Man uru armor", "tvly-key", fetchImpl);
    expect(sent.url).toBe("https://api.tavily.com/search");
    expect(sent.headers.Authorization).toBe("Bearer tvly-key");
    expect(sent.body).toMatchObject({ query: "Fear Itself #7 Iron Man uru armor", include_images: true, include_image_descriptions: true });
    expect(images).toEqual([{ id: "img_1", url: "https://i.redd.it/a.jpg", description: "Iron Man in Uru armor.", pageUrl: null, pageTitle: "", site: "Reddit" }]);
  });

  test("says why when it cannot search", async () => {
    const failing = (status: number) => (async () => new Response("{}", { status })) as unknown as typeof fetch;
    await expect(searchWebImages("x", "", failing(200))).rejects.toThrow("Kunci pencarian web belum diisi");
    await expect(searchWebImages("  ", "tvly-key", failing(200))).rejects.toThrow("Tulis kata kunci");
    await expect(searchWebImages("x", "tvly-key", failing(401))).rejects.toThrow("Kunci pencarian web ditolak");
    await expect(searchWebImages("x", "tvly-key", failing(429))).rejects.toThrow("Kuota pencarian web");
    await expect(searchWebImages("x", "tvly-key", failing(500))).rejects.toThrow("Pencarian gambar sedang tidak bisa dipakai");
    await expect(searchWebImages("x", "tvly-key", (async () => { throw new Error("offline"); }) as unknown as typeof fetch)).rejects.toBeInstanceOf(WebImageError);
  });
});

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);
const WEBP = new Uint8Array([...new TextEncoder().encode("RIFF"), 1, 2, 3, 4, ...new TextEncoder().encode("WEBP"), 0, 0]);
const publicHost = { resolveHost: async () => ["93.184.216.34"] };
const serving = (body: Uint8Array | string, init: ResponseInit = {}) => ({ ...publicHost, fetchImpl: (async () => new Response(body, { status: 200, ...init })) as unknown as typeof fetch });

describe("download gambar pilihan", () => {
  test("a JPEG, PNG or WebP comes back with its type read from the bytes", async () => {
    expect(await downloadWebImage("https://x.test/a", serving(JPEG, { headers: { "content-type": "application/octet-stream" } }))).toMatchObject({ mimeType: "image/jpeg", extension: "jpg" });
    expect(await downloadWebImage("https://x.test/a.png", serving(PNG))).toMatchObject({ mimeType: "image/png", extension: "png" });
    const webp = await downloadWebImage("https://x.test/a.webp", serving(WEBP));
    expect(webp).toMatchObject({ mimeType: "image/webp", extension: "webp" });
    expect(webp.bytes).toEqual(WEBP);
  });

  test("identifies itself, with no browser disguise", async () => {
    let headers: Headers | undefined;
    await downloadWebImage("https://x.test/a.jpg", { ...publicHost, fetchImpl: (async (_url: string, init: any) => { headers = new Headers(init.headers); return new Response(JPEG); }) as unknown as typeof fetch });
    expect(headers?.get("user-agent")).toBe("Ngomten/1.0");
  });

  test("a host that refuses, a page instead of a picture, or a file too large: a message that says what to do", async () => {
    await expect(downloadWebImage("https://x.test/a.jpg", serving("no", { status: 403 }))).rejects.toThrow("Situs ini menolak download otomatis");
    await expect(downloadWebImage("https://x.test/a.jpg", serving("gone", { status: 404 }))).rejects.toThrow("Gambar ini sudah tidak ada");
    await expect(downloadWebImage("https://x.test/a.jpg", serving("<html>login</html>"))).rejects.toThrow("bukan gambar JPG, PNG, atau WebP");
    await expect(downloadWebImage("https://x.test/a.jpg", serving(JPEG, { headers: { "content-length": String(WEB_IMAGE_MAX_BYTES + 1) } }))).rejects.toThrow("terlalu besar");
    const huge = new Uint8Array(WEB_IMAGE_MAX_BYTES + 10);
    huge.set(JPEG);
    await expect(downloadWebImage("https://x.test/a.jpg", serving(huge))).rejects.toThrow("terlalu besar");
  });

  test("an address inside the server's network is never fetched", async () => {
    let fetched = false;
    const inside = { resolveHost: async () => ["10.0.0.5"], fetchImpl: (async () => { fetched = true; return new Response(JPEG); }) as unknown as typeof fetch };
    await expect(downloadWebImage("https://intranet.test/a.jpg", inside)).rejects.toBeInstanceOf(WebImageError);
    await expect(downloadWebImage("http://127.0.0.1:3005/api/storage/x.jpg", inside)).rejects.toBeInstanceOf(WebImageError);
    await expect(downloadWebImage("file:///etc/passwd", inside)).rejects.toBeInstanceOf(WebImageError);
    expect(fetched).toBe(false);
  });
});
