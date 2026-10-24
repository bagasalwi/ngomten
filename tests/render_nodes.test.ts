import { describe, expect, it } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildEncodeSpec, hashNodeToken, newNodeToken, stripThreadLimits } from "../apps/video-renderer/src/render-nodes";
import { safeArgs, safeFileName } from "../apps/render-node/src/main";

function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), "rn-"));
  const tmpDir = path.join(root, "render-1792846567423-v2");
  const storage = path.join(root, "uploads", "content", "cnt_1", "source");
  const fonts = path.join(root, "app", "fonts");
  for (const dir of [tmpDir, storage, fonts]) mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(tmpDir, "overlay.png"), "overlay");
  writeFileSync(path.join(tmpDir, "card.png"), "card");
  writeFileSync(path.join(tmpDir, "subtitles.ass"), "[Script Info]");
  writeFileSync(path.join(storage, "x-video-1.mp4"), "video bytes");
  writeFileSync(path.join(fonts, "Inter-Bold.ttf"), "font");
  writeFileSync(path.join(fonts, "README.txt"), "not a font");
  return { root, tmpDir, media: path.join(storage, "x-video-1.mp4"), fonts };
}

describe("render nodes: the encode a node receives", () => {
  it("keeps the server's command with every path relative to the task folder", async () => {
    const { tmpDir, media, fonts } = fixture();
    const out = path.join(tmpDir, "final.mp4");
    const args = ["-filter_threads", "1", "-filter_complex_threads", "1", "-y", "-threads", "2", "-i", media, "-threads", "2", "-i", path.join(tmpDir, "overlay.png"), "-i", path.join(tmpDir, "card.png"),
      "-filter_complex", `[0:v]setpts=PTS-STARTPTS,fps=30[base];[base]scale=1296:2304:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=x=(W-w)/2+0:y=(H-h)/2+-50:shortest=1[media];[media]ass='${tmpDir}/subtitles.ass':fontsdir='${fonts}'[out]`,
      "-map", "[out]", "-map", "0:a?", "-t", "114.333333", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", out];
    const built = await buildEncodeSpec(args, { tmpDir, output: out, externals: [{ path: media, as: "media" }], fontsDir: fonts, duration: 114.333 });
    expect(built).not.toBeNull();
    const { spec, serverPaths } = built!;
    expect(spec.args).not.toContain("-threads");
    expect(spec.args).not.toContain("-filter_threads");
    expect(spec.args).toContain("in/media.mp4");
    expect(spec.args).toContain("work/overlay.png");
    expect(spec.args.at(-1)).toBe("work/final.mp4");
    expect(spec.args.find((arg) => arg.includes("ass=")))!.toContain("ass='work/subtitles.ass':fontsdir='fonts'");
    expect(spec.files.map((file) => file.name).sort()).toEqual(["fonts/Inter-Bold.ttf", "in/media.mp4", "work/card.png", "work/overlay.png", "work/subtitles.ass"]);
    expect(spec.files.every((file) => /^[0-9a-f]{64}$/.test(file.sha256) && file.size > 0)).toBe(true);
    expect(serverPaths["in/media.mp4"]).toBe(media);
    expect(serverPaths["work/final.mp4"]).toBe(out);
    expect(JSON.stringify(spec)).not.toContain(tmpDir);
    // What the node accepts is what the server sends.
    expect(safeArgs(spec.args)).toBe(true);
    expect(spec.files.every((file) => safeFileName(file.name))).toBe(true);
  });

  it("keeps a render on the server when an unknown server path would remain", async () => {
    const { tmpDir, media } = fixture();
    const out = path.join(tmpDir, "final.mp4");
    const args = ["-i", media, "-i", "/opt/other/thing.png", out];
    expect(await buildEncodeSpec(args, { tmpDir, output: out, externals: [{ path: media, as: "media" }], duration: 5 })).toBeNull();
  });

  it("strips only thread caps", () => {
    expect(stripThreadLimits(["-y", "-threads", "2", "-i", "a", "-filter_threads", "1", "out"])).toEqual(["-y", "-i", "a", "out"]);
  });

  it("node tokens: random, prefixed, stored as a hash", () => {
    const token = newNodeToken();
    expect(token.startsWith("mrn_")).toBe(true);
    expect(token).not.toBe(newNodeToken());
    expect(hashNodeToken(token)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("render node: what it refuses from a server", () => {
  it("paths outside the task folder, parent folders and protocols", () => {
    expect(safeArgs(["-i", "in/media.mp4", "-vf", "scale=iw/2:-2,overlay=x=(W-w)/2", "work/final.mp4"])).toBe(true);
    for (const bad of [
      ["-i", "/etc/passwd", "work/out.mp4"], ["-i", "in/../../secret", "o.mp4"], ["-vf", "ass='/tmp/x.ass'", "o.mp4"],
      ["-i", "C:\\Windows\\win.ini", "o.mp4"], ["-i", "C:/Users/x", "o.mp4"], ["-i", "http://evil/x.mp4", "o.mp4"],
      ["-i", "concat:in/a|in/b", "o.mp4"], ["-vf", "movie=file:in/x", "o.mp4"], ["-i", "\\\\server\\share\\x", "o.mp4"],
    ]) expect([bad, safeArgs(bad)]).toEqual([bad, false]);
    expect(safeFileName("work/overlay.png")).toBe(true);
    expect(safeFileName("work/../x")).toBe(false);
    expect(safeFileName("../x")).toBe(false);
    expect(safeFileName("other/x")).toBe(false);
  });
});
