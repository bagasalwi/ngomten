import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withPieces } from "../apps/video-renderer/src/pieces";

/**
 * Belah klip through real ffmpeg: a source that changes colour every two seconds (red, green, blue)
 * with a tone only under the green part, cut into pieces and played in another order.
 */
const run = async (args: string[]) => {
  const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(child.stdout).arrayBuffer(), new Response(child.stderr).text(), child.exited]);
  if (code) throw new Error(`${args[0]} failed: ${err.slice(-1500)}`);
  return Buffer.from(out);
};
let dir = "", source = "", silent = "", over = "";
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "video-pieces-"));
  source = join(dir, "source.mp4"); silent = join(dir, "silent.mp4"); over = join(dir, "over.png");
  const colour = (c: string) => ["-f", "lavfi", "-i", `color=c=${c}:s=320x180:r=30:d=2`];
  const three = ["-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1[v]", "-map", "[v]"];
  const x264 = ["-c:v", "libx264", "-preset", "ultrafast", "-g", "250", "-pix_fmt", "yuv420p"];
  await run(["ffmpeg", "-y", "-v", "error", ...colour("0xFF0000"), ...colour("0x00FF00"), ...colour("0x0000FF"), "-f", "lavfi", "-i", "sine=frequency=440:duration=6",
    "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1[v];[3:a]volume=0:enable='lt(t,2)+gte(t,4)'[a]", "-map", "[v]", "-map", "[a]", ...x264, "-c:a", "aac", source]);
  await run(["ffmpeg", "-y", "-v", "error", ...colour("0xFF0000"), ...colour("0x00FF00"), ...colour("0x0000FF"), ...three, ...x264, silent]);
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black@0:s=320x180,format=rgba", "-frames:v", "1", over]);
});
afterAll(async () => { await rm(dir, { recursive: true, force: true }); });

const PIECES = [{ start: 4.5, end: 5.5 }, { start: 0.5, end: 1 }, { start: 2, end: 3.5 }];
/** A design's command as its builder writes it: input 0 already reads the first piece. */
const command = (input: string, output: string, graph = "[0:v]scale=320:180[bg];[bg][1:v]overlay=0:0[out]") => ["-y", "-ss", "4.5", "-t", "1", "-i", input, "-i", over, "-filter_complex", graph, "-map", "[out]", "-map", "0:a?",
  "-t", "3", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", output];
async function colourAt(file: string, seconds: number) {
  const [r, g, b] = await run(["ffmpeg", "-v", "error", "-ss", String(seconds), "-i", file, "-frames:v", "1", "-vf", "scale=1:1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
  return r > 150 && g < 100 ? "red" : g > 150 && r < 110 ? "green" : b > 150 && g < 100 ? "blue" : `${r},${g},${b}`;
}
/** Mean loudness (dB) of a part of a file. */
async function loudness(file: string, start: number, length: number) {
  const child = Bun.spawn(["ffmpeg", "-hide_banner", "-ss", String(start), "-t", String(length), "-i", file, "-af", "volumedetect", "-vn", "-f", "null", "-"], { stderr: "pipe", stdout: "ignore" });
  const text = await new Response(child.stderr).text();
  return Number(/mean_volume: (-?[\d.]+|-inf) dB/.exec(text)?.[1] ?? "-Infinity");
}
const length = async (file: string) => Number(JSON.parse((await run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", file])).toString()).format.duration);

describe("withPieces", () => {
  test("one piece leaves the command alone", () => {
    const args = command(source, "out.mp4");
    expect(withPieces(args, { input: source, pieces: PIECES.slice(0, 1), hasAudio: true })).toBe(args);
  });

  test("the pieces play in list order, each with its own sound", async () => {
    const out = join(dir, "pieces.mp4");
    await run(["ffmpeg", "-v", "error", ...withPieces(command(source, out), { input: source, pieces: PIECES, hasAudio: true })]);
    expect(await length(out)).toBeCloseTo(3, 1);
    expect(await Promise.all([0, 0.5, 0.95, 1.05, 1.4, 1.55, 2.2, 2.9].map((t) => colourAt(out, t)))).toEqual(["blue", "blue", "blue", "red", "red", "green", "green", "green"]);
    // The tone belongs to the green part only.
    expect(await loudness(out, 0.1, 1.2)).toBeLessThan(-50);
    expect(await loudness(out, 1.6, 1.2)).toBeGreaterThan(-30);
  }, 60_000);

  test("a graph that reads the video twice, and one that reads its sound", async () => {
    const out = join(dir, "twice.mp4");
    const graph = "[0:v]scale=320:180,boxblur=5[bg];[0:v]scale=160:90[fg];[bg][fg]overlay=80:45[c];[c][1:v]overlay=0:0[out];[0:a]atrim=0:3,asetpts=PTS-STARTPTS[aout]";
    const args = command(source, out, graph).map((arg) => (arg === "0:a?" ? "[aout]" : arg));
    await run(["ffmpeg", "-v", "error", ...withPieces(args, { input: source, pieces: PIECES, hasAudio: true })]);
    expect(await Promise.all([0.5, 1.2, 2.2].map((t) => colourAt(out, t)))).toEqual(["blue", "red", "green"]);
    expect(await loudness(out, 1.6, 1.2)).toBeGreaterThan(-30);
  }, 60_000);

  test("a video without sound", async () => {
    const out = join(dir, "silent-out.mp4");
    const args = withPieces(command(silent, out), { input: silent, pieces: PIECES, hasAudio: false });
    expect(args).not.toContain("0:a?");
    await run(["ffmpeg", "-v", "error", ...args]);
    expect(await Promise.all([0.5, 1.2, 2.2].map((t) => colourAt(out, t)))).toEqual(["blue", "red", "green"]);
  }, 60_000);

  test("a command it does not understand is refused, not rendered wrong", () => {
    expect(() => withPieces(["-i", over, "-i", source, "-filter_complex", "x"], { input: source, pieces: PIECES, hasAudio: true })).toThrow("input pertama");
    expect(() => withPieces(["-i", source], { input: source, pieces: PIECES, hasAudio: true })).toThrow("-filter_complex");
  });
});
