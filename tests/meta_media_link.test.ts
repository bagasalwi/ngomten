import { describe, expect, test } from "bun:test";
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
