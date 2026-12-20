import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { MediaProcessingService, VideoImportRejection } from "../packages/media-processing/src";
import { publicFetchConfig } from "../packages/shared/src/public-fetch";

// Remote downloads go through publicFetch: every test host "resolves" to a public address, no DNS.
const originalResolve = publicFetchConfig.resolveHost;
beforeAll(() => { publicFetchConfig.resolveHost = async () => ["93.184.215.14"]; });
afterAll(() => { publicFetchConfig.resolveHost = originalResolve; });

const dirs: string[] = [];
const originalBinary = process.env.YT_DLP_PATH;
const originalFetch = globalThis.fetch;
afterEach(async () => {
  globalThis.fetch = originalFetch;
  if (originalBinary === undefined) delete process.env.YT_DLP_PATH;
  else process.env.YT_DLP_PATH = originalBinary;
  await Promise.all(dirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});
async function fakeDownloader(metadata: object = { id: "123", title: "Video", duration: 1 }, invalidVideo = false) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "media-file-test-"));
  dirs.push(dir);
  const fixture = path.join(dir, "fixture.mp4");
  if (invalidVideo) await fs.writeFile(fixture, "invalid video");
  else {
    const result = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=64x64:d=1", "-c:v", "libx264", "-pix_fmt", "yuv420p", fixture]);
    expect(result.status).toBe(0);
  }
  const marker = path.join(dir, "download-path");
  const binary = path.join(dir, "fake-yt-dlp");
  await fs.writeFile(binary, `#!/bin/sh
for arg in "$@"; do
  if [ "$arg" = "--dump-single-json" ]; then
    printf '%s\\n' '${JSON.stringify(metadata)}'
    exit 0
  fi
done
previous=''
for arg in "$@"; do
  if [ "$previous" = '-o' ]; then target=$(printf '%s' "$arg" | sed 's/%(ext)s/mp4/;s/%(id)s/123/'); fi
  previous="$arg"
done
cp '${fixture}' "$target"
printf '%s' "$target" > '${marker}'
printf '%s\\n' "$target"
`);
  await fs.chmod(binary, 0o755);
  process.env.YT_DLP_PATH = binary;
  return { fixture, marker };
}
const url = "https://www.tiktok.com/@mokultur/video/7300000000000000000";

test("file video import retains its playable file until explicit idempotent cleanup", async () => {
  await fakeDownloader();
  const result = await new MediaProcessingService().downloadVideoFileFromUrl(url);
  try {
    const media = result.media[0];
    expect(media.width).toBe(64);
    expect(media.size).toBe((await fs.stat(media.filePath)).size);
    expect(media.size).toBeGreaterThan(0);
    expect("buffer" in media).toBe(false);
    dirs.push(path.dirname(media.filePath));
  } finally { await result.cleanup(); }
  expect(await fs.exists(result.media[0].filePath)).toBe(false);
  await result.cleanup();
});

test("invalid downloaded video removes its temporary directory before rejecting", async () => {
  const { marker } = await fakeDownloader({}, true);
  await expect(new MediaProcessingService().downloadVideoFileFromUrl(url)).rejects.toBeInstanceOf(VideoImportRejection);
  const filePath = await fs.readFile(marker, "utf8");
  expect(await fs.exists(path.dirname(filePath))).toBe(false);
});

test("remote import streams response bytes to a caller-owned file", async () => {
  globalThis.fetch = (async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode("video bytes")); controller.close(); },
  }), { headers: { "content-type": "video/mp4" } })) as typeof fetch;
  const result = await new MediaProcessingService().downloadRemoteMediaFile("https://example.com/clip.mp4");
  try {
    expect(result.size).toBe(11);
    expect(result.filename).toBe("clip.mp4");
    expect(await fs.readFile(result.filePath, "utf8")).toBe("video bytes");
    expect("buffer" in result).toBe(false);
  } finally { await result.cleanup(); }
  expect(await fs.exists(path.dirname(result.filePath))).toBe(false);
});

test("remote import rejects an oversized response before reading its body", async () => {
  let cancelled = false;
  globalThis.fetch = (async () => new Response(new ReadableStream({ cancel() { cancelled = true; } }), {
    headers: { "content-length": String(301 * 1024 * 1024) },
  })) as typeof fetch;
  await expect(new MediaProcessingService().downloadRemoteMediaFile("https://example.com/large.mp4")).rejects.toBeInstanceOf(VideoImportRejection);
  expect(cancelled).toBe(true);
});

test("X fallback retains downloaded files until result cleanup", async () => {
  const { marker } = await fakeDownloader();
  globalThis.fetch = (async () => new Response("", { status: 404 })) as typeof fetch;
  const result = await new MediaProcessingService().downloadMediaFilesFromX("https://x.com/example/status/123");
  try {
    expect(result.media).toHaveLength(1);
    expect(result.media[0].width).toBe(64);
    expect(result.media[0].size).toBeGreaterThan(0);
    expect(await fs.exists(result.media[0].filePath)).toBe(true);
  } finally { await result.cleanup(); }
  expect(await fs.exists(path.dirname(await fs.readFile(marker, "utf8")))).toBe(false);
});

test("X direct video import returns streamed files with cleanup", async () => {
  const { fixture } = await fakeDownloader();
  const bytes = await fs.readFile(fixture);
  globalThis.fetch = (async (input: any) => String(input).includes("api.fxtwitter.com")
    ? Response.json({ tweet: { text: "Example", media: { videos: [{ url: "https://video.example/clip.mp4" }] } } })
    : new Response(bytes, { headers: { "content-type": "video/mp4" } })) as typeof fetch;
  const result = await new MediaProcessingService().downloadMediaFilesFromX("https://x.com/example/status/123");
  try {
    expect(result.media).toHaveLength(1);
    expect(result.media[0].metadata?.provider).toBe("fxtwitter");
    expect(result.media[0].width).toBe(64);
    expect(await fs.exists(result.media[0].filePath)).toBe(true);
  } finally { await result.cleanup(); }
  expect(await fs.exists(path.dirname(result.media[0].filePath))).toBe(false);
});

// fxtwitter v1 answered 404 for the CHAINSAWMAN_PR trailer while v2 (conversation) served it (20 Dec 2026).
test("X import takes the video from fxtwitter's v2 conversation when v1 answers 404", async () => {
  const { fixture } = await fakeDownloader();
  const bytes = await fs.readFile(fixture);
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    if (url.includes("/2/conversation/")) return Response.json({ code: 200, status: { text: "Trailer", author: { name: "PR", screen_name: "pr" }, media: { videos: [{ url: "https://video.example/v2.mp4", width: 1920, height: 1080, duration: 106 }] } } });
    if (url.includes("api.fxtwitter.com")) return Response.json({ code: 404, message: "NOT_FOUND", tweet: null }, { status: 404 });
    return new Response(bytes, { headers: { "content-type": "video/mp4" } });
  }) as typeof fetch;
  const result = await new MediaProcessingService().downloadMediaFilesFromX("https://x.com/pr/status/123");
  try {
    expect(result.tweetText).toBe("Trailer");
    expect(result.authorUsername).toBe("pr");
    expect(result.media).toHaveLength(1);
    expect(result.media[0].type).toBe("video");
    expect(result.media[0].metadata?.provider).toBe("fxtwitter");
    expect(result.media[0].metadata?.sourceUrl).toBe("https://video.example/v2.mp4");
  } finally { await result.cleanup(); }
});
