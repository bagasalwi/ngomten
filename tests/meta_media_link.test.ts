import { describe, expect, test } from "bun:test";
import { afterAll, beforeAll } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { LocalStorageProvider } from "../packages/storage/src";
import { serveMediaLink } from "../apps/web/src/lib/server/media-link-serve";
import { MediaLinkConfigError, mediaLinkUrl, readMediaLink, signMediaLink } from "../packages/publishing/src/media-link";

const env = { SOCIAL_SECRETS_KEY: Buffer.alloc(32, 7).toString("base64"), PUBLIC_APP_URL: "https://app.example" };
const NOW = new Date("2026-12-21T10:00:00Z");
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);

function flip(text: string, at: number) {
  const c = text[at];
  return text.slice(0, at) + (c === "A" ? "B" : "A") + text.slice(at + 1);
}

describe("signed media links", () => {
  test("round trip within two hours", () => {
    const token = signMediaLink("renders/a/b.png", NOW, env);
    expect(readMediaLink(token, minutes(119), env)).toBe("renders/a/b.png");
    expect(readMediaLink(token, minutes(121), env)).toBeNull();
  });

  test("tampered payload or signature is refused", () => {
    const token = signMediaLink("renders/a/b.png", NOW, env);
    const [payload, sig] = token.split(".");
    expect(readMediaLink(`${flip(payload, 3)}.${sig}`, NOW, env)).toBeNull();
    expect(readMediaLink(`${payload}.${flip(sig, 3)}`, NOW, env)).toBeNull();
    expect(readMediaLink("garbage", NOW, env)).toBeNull();
  });

  test("other secrets key refuses", () => {
    const token = signMediaLink("renders/a/b.png", NOW, env);
    expect(readMediaLink(token, NOW, { ...env, SOCIAL_SECRETS_KEY: Buffer.alloc(32, 9).toString("base64") })).toBeNull();
  });

  test("only known prefixes", () => {
    expect(() => signMediaLink("branding/x.png", NOW, env)).toThrow();
    expect(() => signMediaLink("social/../etc/passwd", NOW, env)).toThrow();
    for (const key of ["content/c/1.mp4", "renders/r/2.png", "social/ws/3.jpg"]) {
      expect(readMediaLink(signMediaLink(key, NOW, env), NOW, env)).toBe(key);
    }
  });

  test("url uses PUBLIC_APP_URL, else ORIGIN, https only", () => {
    const a = mediaLinkUrl("renders/a/b.png", NOW, { ...env, PUBLIC_APP_URL: "https://a.example/" });
    expect(a.startsWith("https://a.example/api/social/media/")).toBe(true);
    expect(a.endsWith("/b.png")).toBe(true);
    const token = a.split("/")[6];
    expect(readMediaLink(token, NOW, env)).toBe("renders/a/b.png");
    const o = mediaLinkUrl("renders/a/b.png", NOW, { SOCIAL_SECRETS_KEY: env.SOCIAL_SECRETS_KEY, ORIGIN: "https://o.example" });
    expect(o.startsWith("https://o.example/api/social/media/")).toBe(true);
    expect(() => mediaLinkUrl("renders/a/b.png", NOW, { ...env, PUBLIC_APP_URL: "http://a.example" })).toThrow(MediaLinkConfigError);
    expect(() => mediaLinkUrl("renders/a/b.png", NOW, { SOCIAL_SECRETS_KEY: env.SOCIAL_SECRETS_KEY })).toThrow(MediaLinkConfigError);
  });
});

describe("the signed media route", () => {
  let dir = "";
  let storage: LocalStorageProvider;
  const video = new Uint8Array(Array.from({ length: 64 }, (_, i) => i));
  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "meta-link-"));
    storage = new LocalStorageProvider(dir);
    await storage.put("renders/a/clip.mp4", video, "video/mp4");
    await storage.put("social/ws/pic.jpg", new Uint8Array([1, 2, 3]), "image/jpeg");
  });
  afterAll(async () => { if (dir) await rm(dir, { recursive: true, force: true }); });

  test("serves the file, never cached", async () => {
    const response = await serveMediaLink(signMediaLink("renders/a/clip.mp4", NOW, env), null, storage, minutes(5), env);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("video/mp4");
    expect(response.headers.get("Cache-Control")).toBe("private, max-age=0, no-store");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(video);
    const picture = await serveMediaLink(signMediaLink("social/ws/pic.jpg", NOW, env), null, storage, minutes(5), env);
    expect(picture.headers.get("Content-Type")).toBe("image/jpeg");
  });

  test("a range of a video", async () => {
    const response = await serveMediaLink(signMediaLink("renders/a/clip.mp4", NOW, env), "bytes=0-9", storage, minutes(5), env);
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toBe("bytes 0-9/64");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(video.slice(0, 10));
  });

  test("missing file, bad token or an expired link: 404", async () => {
    expect((await serveMediaLink(signMediaLink("renders/a/gone.mp4", NOW, env), null, storage, minutes(5), env)).status).toBe(404);
    expect((await serveMediaLink("nonsense.token", null, storage, minutes(5), env)).status).toBe(404);
    expect((await serveMediaLink(signMediaLink("renders/a/clip.mp4", NOW, env), null, storage, minutes(121), env)).status).toBe(404);
  });
});
