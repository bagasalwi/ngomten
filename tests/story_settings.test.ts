import { describe, expect, test } from "bun:test";
import {
  BUILTIN_STORY_DEFAULTS, defaultStoryContent, readStoryDefaults, readStorySettings, storySummary, storyTargetOptions, storyVideoFits,
} from "../packages/shared/src/story-settings";

const clip = (duration: number, extra: Record<string, unknown> = {}) => ({ storageKey: "content/c/r.mp4", mimeType: "video/mp4", duration, ...extra });
const token = { connection: "meta_token" as const, videoFits: false };
const session = { connection: "session" as const, videoFits: true };

describe("storyVideoFits", () => {
  test("Reels or video of 3–60 s and at most 100 MB", () => {
    expect(storyVideoFits("reels", clip(30))).toBe(true);
    expect(storyVideoFits("video", clip(3))).toBe(true);
    expect(storyVideoFits("reels", clip(60))).toBe(true);
    expect(storyVideoFits("reels", clip(2.9))).toBe(false);
    expect(storyVideoFits("reels", clip(61))).toBe(false);
    expect(storyVideoFits("photo", clip(30))).toBe(false);
    expect(storyVideoFits("reels", clip(30, { bytes: 101 * 1024 * 1024 }))).toBe(false);
    expect(storyVideoFits("reels", clip(30, { bytes: null }))).toBe(true);
    expect(storyVideoFits("reels", { storageKey: "content/c/a.jpg", mimeType: "image/jpeg", duration: 30 })).toBe(false);
    expect(storyVideoFits("reels", undefined)).toBe(false);
  });
});

describe("defaultStoryContent", () => {
  test("token: same video when it fits, else the card; session: the reshare sticker", () => {
    expect(defaultStoryContent("meta_token", true)).toBe("video");
    expect(defaultStoryContent("meta_token", false)).toBe("card");
    expect(defaultStoryContent("session", true)).toBe("sticker");
  });
});

describe("readStorySettings", () => {
  test("nothing given: the built-in defaults", () => {
    expect(readStorySettings({}, token)).toEqual({ content: "card", label: "POST BARU", hint: null, background: { kind: "blur" }, showLogo: true });
    expect(readStorySettings(null, session).content).toBe("sticker");
  });

  test("content must suit the connection and the video", () => {
    expect(readStorySettings({ content: "sticker" }, token).content).toBe("card");
    expect(readStorySettings({ content: "video" }, session).content).toBe("sticker");
    expect(readStorySettings({ content: "video" }, token).content).toBe("card");
    expect(readStorySettings({ content: "video" }, { connection: "meta_token", videoFits: true }).content).toBe("video");
    expect(readStorySettings({ content: "card" }, session).content).toBe("card");
  });

  test("label: trimmed, one line, at most 24 characters, never empty", () => {
    expect(readStorySettings({ label: "  <b>Baru</b>\n" }, token).label).toBe("<b>Baru</b>");
    expect(readStorySettings({ label: "Rilis\nbaru" }, token).label).toBe("Rilis baru");
    expect(readStorySettings({ label: "x".repeat(30) }, token).label).toBe("x".repeat(24));
    expect(readStorySettings({ label: "   " }, token).label).toBe("POST BARU");
    expect(readStorySettings({ label: 42 }, token).label).toBe("POST BARU");
  });

  test("hint: one line, at most 90, empty means automatic", () => {
    expect(readStorySettings({ hint: "y".repeat(200) }, token).hint).toBe("y".repeat(90));
    expect(readStorySettings({ hint: "" }, token).hint).toBeNull();
    expect(readStorySettings({ hint: "   " }, token).hint).toBeNull();
    expect(readStorySettings({ hint: "Lihat\nprofil" }, token).hint).toBe("Lihat profil");
  });

  test("background: blur, brand, or a #RRGGBB colour", () => {
    expect(readStorySettings({ background: { kind: "color", color: "#ff00aa" } }, token).background).toEqual({ kind: "color", color: "#FF00AA" });
    expect(readStorySettings({ background: { kind: "color", color: "red" } }, token).background).toEqual({ kind: "blur" });
    expect(readStorySettings({ background: { kind: "brand" } }, token).background).toEqual({ kind: "brand" });
    expect(readStorySettings({ background: { kind: "gradient" } }, token).background).toEqual({ kind: "blur" });
  });

  test("only a real false hides the logo", () => {
    expect(readStorySettings({ showLogo: "no" }, token).showLogo).toBe(true);
    expect(readStorySettings({ showLogo: false }, token).showLogo).toBe(false);
  });

  test("missing fields come from the workspace defaults", () => {
    const defaults = { ...BUILTIN_STORY_DEFAULTS, label: "SEGERA", background: { kind: "brand" as const }, showLogo: false };
    expect(readStorySettings({ hint: "Cek profil" }, { ...token, defaults })).toEqual({ content: "card", label: "SEGERA", hint: "Cek profil", background: { kind: "brand" }, showLogo: false });
  });
});

describe("readStoryDefaults", () => {
  test("reads what an admin saved; nothing saved is the built-in set", () => {
    expect(readStoryDefaults({ enabled: true, label: "X", background: { kind: "brand" }, showLogo: false })).toEqual({ enabled: true, label: "X", hint: null, background: { kind: "brand" }, showLogo: false });
    expect(readStoryDefaults(null)).toEqual(BUILTIN_STORY_DEFAULTS);
    expect(readStoryDefaults({ enabled: "yes" }).enabled).toBe(false);
  });
});

describe("storySummary", () => {
  const base = { content: "card" as const, label: "POST BARU", hint: null, background: { kind: "blur" as const }, showLogo: true };
  test("one line for Cek & kirim and Publikasi", () => {
    expect(storySummary(base)).toBe('Kartu "POST BARU", latar buram');
    expect(storySummary({ ...base, background: { kind: "brand" } })).toBe('Kartu "POST BARU", warna brand');
    expect(storySummary({ ...base, background: { kind: "color", color: "#FF00AA" } })).toBe('Kartu "POST BARU", warna #FF00AA');
    expect(storySummary({ ...base, content: "video" })).toBe("Video yang sama");
    expect(storySummary({ ...base, content: "sticker" })).toBe("Post asli (bisa diketuk)");
  });
});

describe("storyTargetOptions (createPost)", () => {
  const photo = { storageKey: "renders/a.png", mimeType: "image/png" };
  test("Story on: the switch and the checked settings", () => {
    expect(storyTargetOptions({ shareToStory: true, story: { content: "sticker", label: "Baru" } }, { kind: "photo", connection: "meta_token", file: photo })).toEqual({
      shareToStory: true, story: { content: "card", label: "Baru", hint: null, background: { kind: "blur" }, showLogo: true },
    });
  });
  test("Story on without settings (older clients): only the switch, the worker keeps the old Story", () => {
    expect(storyTargetOptions({ shareToStory: true }, { kind: "photo", connection: "session", file: photo })).toEqual({ shareToStory: true });
  });
  test("Story off, or the post is a Story itself: nothing", () => {
    expect(storyTargetOptions({ shareToStory: false, story: { content: "card" } }, { kind: "photo", connection: "session", file: photo })).toEqual({});
    expect(storyTargetOptions({ shareToStory: true, story: {} }, { kind: "story", connection: "session", file: photo })).toEqual({});
  });
});
