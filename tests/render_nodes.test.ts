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

describe("render node: an allowlist for paths, options and filters", () => {
  /** The server's real encode commands, made relative by buildEncodeSpec, must pass. */
  async function relativeSpec(make: (dir: string, media: string, fonts: string) => string[], withFonts = false) {
    const { tmpDir, media, fonts } = fixture();
    const args = make(tmpDir, media, fonts);
    const built = await buildEncodeSpec(args, { tmpDir, output: path.join(tmpDir, "final.mp4"), externals: [{ path: media, as: "media" }], fontsDir: withFonts ? fonts : undefined, duration: 10 });
    expect(built).not.toBeNull();
    return built!.spec.args;
  }

  it("accepts the server's own commands (video and photo, karaoke ASS, blur backdrop, Classic White)", async () => {
    const { highlightFfmpegArgs } = await import("../apps/video-renderer/src/highlight");
    const { reelsCardFfmpegArgs } = await import("../apps/video-renderer/src/reels-card");
    const { musicLyricsFfmpegArgs } = await import("../apps/video-renderer/src/music-lyrics");
    const { classicWhiteFilter } = await import("../apps/video-renderer/src/news-overlay");
    const engine = await import("../packages/template-engine/src/index");
    for (const isVideo of [true, false]) {
      expect(safeArgs(await relativeSpec((dir, media) => highlightFfmpegArgs(media, isVideo, path.join(dir, "overlay.png"), path.join(dir, "final.mp4"), engine.resolveHighlight({}), 12, 20, "veryfast")))).toBe(true);
      expect(safeArgs(await relativeSpec((dir, media) => reelsCardFfmpegArgs(media, isVideo, path.join(dir, "overlay.png"), path.join(dir, "card.png"), path.join(dir, "final.mp4"), engine.resolveReelsCard({}), 12, 20, "veryfast")))).toBe(true);
    }
    const lyrics = await relativeSpec((dir, media, fonts) => musicLyricsFfmpegArgs(media, true, path.join(dir, "overlay.png"), path.join(dir, "final.mp4"), engine.resolveMusicLyrics({}), 12, 20, "veryfast", engine.assFilter(path.join(dir, "subtitles.ass"), fonts)), true);
    expect(lyrics.join(" ")).toContain("ass='work/subtitles.ass':fontsdir='fonts'");
    expect(safeArgs(lyrics)).toBe(true);
    const news = { width: 1080, height: 1920, targetW: 1008, targetH: 570, videoTop: 360, mediaOffsetX: 0 };
    const blur = `[0:v]${engine.blurBackdropFilter(25, 5, 1080, 1920, "lanczos")}[bg];[0:v]scale=w='min(iw*1,1080)':h=-2:flags=lanczos[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2+(0)[comp];[comp][1:v]overlay=0:0[out]`;
    for (const graph of [classicWhiteFilter(news, 5), blur, engine.editorialVideoFilter("pop-culture-spotlight", false)]) {
      const args = ["-y", "-loop", "1", "-t", "5", "-i", "in/media.jpg", "-i", "work/overlay.png", "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100",
        "-filter_complex", graph, "-map", "[out]", "-map", "2:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "-movflags", "+faststart", "work/final.mp4"];
      expect([graph, safeArgs(args)]).toEqual([graph, true]);
    }
  });

  it("refuses unknown options, formats and filters, and outputs outside work/", () => {
    const ok = ["-i", "in/media.mp4", "work/final.mp4"];
    expect(safeArgs(ok)).toBe(true);
    for (const bad of [
      ["-filter_complex_script", "work/graph.txt", ...ok], ["-attach", "in/media.mp4", ...ok], ["-progress", "work/p.txt", ...ok], ["-report", ...ok],
      ["-f", "concat", "-i", "in/list.txt", "work/final.mp4"], ["-f", "tee", ...ok], ["-f", "lavfi", "-i", "movie=in/media.mp4", "work/final.mp4"],
      ["-i", "in/media.mp4", "-vf", "sendcmd=f=work/cmds.txt", "work/final.mp4"], ["-i", "in/media.mp4", "-af", "azmq", "work/final.mp4"],
      ["-i", "in/media.mp4", "-vf", "frei0r=filter_name=x", "work/final.mp4"], ["-i", "in/media.mp4", "-vf", "subtitles=filename='in/x\\:y'", "work/final.mp4"],
      ["-i", "in/media.mp4", "-vf", "ass='work/x.ass':fontsdir='/usr/share/fonts'", "work/final.mp4"], ["-i", "in/media.mp4", "-vf", "ass=work/x.ass:fontsdir=etc", "work/final.mp4"],
      ["-i", "in/media.mp4", "in/overwrite.mp4"], ["-i", "in/media.mp4", "final.mp4"], ["-i", "in/media.mp4"],
      ["-i", "in/media.mp4", "-metadata", "title=x", "work/final.mp4"], ["-i", "in/media.mp4", "-c:v", "libx264 -x", "work/final.mp4"],
      ["-i", "rtmp://evil/live", "work/final.mp4"], ["-i", "in/media.mp4", "-map", "[out] x", "work/final.mp4"],
    ]) expect([bad, safeArgs(bad)]).toEqual([bad, false]);
  });
});
