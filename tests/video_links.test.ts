import { describe, expect, test } from "bun:test";
import { parseVideoLink } from "../packages/shared/src/video-links";
import { buildSourceKey } from "../packages/content-engine/src";

describe("public post and video links", () => {
  test("deduplicates common forms of the same video", () => {
    expect(parseVideoLink("https://youtu.be/dQw4w9WgXcQ?t=12")?.sourceKey)
      .toBe(parseVideoLink("https://www.youtube.com/shorts/dQw4w9WgXcQ")?.sourceKey);
    expect(parseVideoLink("https://www.facebook.com/watch?v=12345&ref=share")?.sourceKey)
      .toBe(parseVideoLink("https://m.facebook.com/reel/12345")?.sourceKey);
    expect(parseVideoLink("https://www.facebook.com/video.php?v=12345")?.sourceKey)
      .toBe(parseVideoLink("https://m.facebook.com/reel/12345")?.sourceKey);
    expect(parseVideoLink("https://twitter.com/Mokultur/status/12345?s=20")?.sourceKey)
      .toBe(buildSourceKey({ sourceType: "x", sourceUrl: "https://x.com/Mokultur/status/12345" }));
    expect(parseVideoLink("https://x.com/RumiTweetz/status/2002300372556140797/video/1"))
      .toEqual(parseVideoLink("https://x.com/RumiTweetz/status/2002300372556140797"));
  });

  test("accepts public single-video and share-link forms", () => {
    expect(parseVideoLink("https://www.tiktok.com/@mokultur/video/7654321")?.platform).toBe("tiktok");
    expect(parseVideoLink("https://vm.tiktok.com/ZMxyz123/")?.platform).toBe("tiktok");
    expect(parseVideoLink("https://www.tiktok.com/t/ZTxyz123/")?.platform).toBe("tiktok");
    expect(parseVideoLink("https://fb.watch/abcDEF12/")?.platform).toBe("facebook");
    expect(parseVideoLink("https://www.youtube.com/live/dQw4w9WgXcQ")?.platform).toBe("youtube");
  });

  test("rejects playlists, profiles, credentials, and lookalike hosts", () => {
    for (const url of [
      "https://www.youtube.com/playlist?list=PL123",
      "https://www.tiktok.com/@mokultur",
      "https://x.com/mokultur",
      "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
      "https://user:pass@www.youtube.com/watch?v=dQw4w9WgXcQ",
      "http://127.0.0.1/watch?v=dQw4w9WgXcQ",
    ]) expect(parseVideoLink(url)).toBeNull();
  });
});

test("yt-dlp impersonation is opt-in and only accepts a plain target name", async () => {
  const { ytDlpImpersonateArgs } = await import("../packages/media-processing/src/index");
  expect(ytDlpImpersonateArgs({})).toEqual([]);
  expect(ytDlpImpersonateArgs({ YT_DLP_IMPERSONATE: "chrome" })).toEqual(["--impersonate", "chrome"]);
  expect(ytDlpImpersonateArgs({ YT_DLP_IMPERSONATE: "chrome-136:macos-15" })).toEqual(["--impersonate", "chrome-136:macos-15"]);
  expect(ytDlpImpersonateArgs({ YT_DLP_IMPERSONATE: "chrome --exec rm" })).toEqual([]);
});

import { DISABLED_VIDEO_PLATFORM_MESSAGE, isVideoPlatformDisabled, parseDisabledVideoPlatforms } from "../packages/shared/src/video-links";

describe("Platforms a server turns off (DISABLED_VIDEO_PLATFORMS)", () => {
  test("none by default; a listed platform is recognised but disabled, the others stay on", () => {
    const youtube = parseVideoLink("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(parseDisabledVideoPlatforms(undefined)).toEqual([]);
    expect(isVideoPlatformDisabled(youtube, [])).toBe(false);
    const off = parseDisabledVideoPlatforms(" YouTube, nope ,facebook");
    expect(off).toEqual(["youtube", "facebook"]);
    expect(isVideoPlatformDisabled(youtube, off)).toBe(true);
    expect(isVideoPlatformDisabled(parseVideoLink("https://youtu.be/dQw4w9WgXcQ"), off)).toBe(true);
    expect(isVideoPlatformDisabled(parseVideoLink("https://www.tiktok.com/@a/video/7300000000000000000"), off)).toBe(false);
    expect(isVideoPlatformDisabled(parseVideoLink("https://x.com/a/status/123"), off)).toBe(false);
    expect(DISABLED_VIDEO_PLATFORM_MESSAGE).toContain("Gambar atau video");
  });
});

