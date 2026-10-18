import { afterEach, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { mediaProcessingService, VideoImportRejection } from "../packages/media-processing/src";

const originalBinary = process.env.YT_DLP_PATH;
const workDirs: string[] = [];

afterEach(async () => {
  if (originalBinary === undefined) delete process.env.YT_DLP_PATH;
  else process.env.YT_DLP_PATH = originalBinary;
  await Promise.all(workDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

test("imports video metadata and a playable media asset", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mokusocial-import-test-"));
  workDirs.push(dir);
  const fixture = path.join(dir, "fixture.mp4");
  const ffmpeg = spawnSync("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=64x64:d=1",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", fixture,
  ]);
  expect(ffmpeg.status).toBe(0);

  const binary = path.join(dir, "fake-yt-dlp");
  await fs.writeFile(binary, `#!/bin/sh
for arg in "$@"; do
  if [ "$arg" = "--dump-single-json" ]; then
    printf '%s\\n' '{"id":"12345","title":"Actual video title","description":"Actual post description","duration":1}'
    exit 0
  fi
done
previous=''
for arg in "$@"; do
  if [ "$previous" = '-o' ]; then target=$(printf '%s' "$arg" | sed 's/%(ext)s/mp4/'); fi
  previous="$arg"
done
cp '${fixture}' "$target"
printf '%s\\n' "$target"
`);
  await fs.chmod(binary, 0o755);
  process.env.YT_DLP_PATH = binary;

  const result = await mediaProcessingService.downloadVideoFromUrl("https://www.tiktok.com/@mokultur/video/7300000000000000000");
  expect(result.externalId).toBe("12345");
  expect(result.text).toContain("Actual post description");
  expect(result.media).toHaveLength(1);
  expect(result.media[0].type).toBe("video");
  expect(result.media[0].width).toBe(64);
  expect(result.media[0].buffer.length).toBeGreaterThan(0);
});

test("rejects a long video before download", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mokusocial-import-limit-test-"));
  workDirs.push(dir);
  const binary = path.join(dir, "fake-yt-dlp");
  await fs.writeFile(binary, `#!/bin/sh
printf '%s\\n' '{"id":"12345","title":"Long video","duration":1300}'
`);
  await fs.chmod(binary, 0o755);
  process.env.YT_DLP_PATH = binary;
  await expect(mediaProcessingService.downloadVideoFromUrl("https://www.tiktok.com/@mokultur/video/7300000000000000000"))
    .rejects.toBeInstanceOf(VideoImportRejection);
});
