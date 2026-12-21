import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { prepareMetaJpeg } from "../apps/worker/src/meta-media";

let dir = "";
async function run(cmd: string[]): Promise<Uint8Array> {
  const proc = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const out = new Uint8Array(await new Response(proc.stdout).arrayBuffer());
  if ((await proc.exited) !== 0) throw new Error(`${cmd[0]} failed: ${await new Response(proc.stderr).text()}`);
  return out;
}
async function probe(file: string) {
  const text = new TextDecoder().decode(await run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name,width,height", "-of", "csv=p=0", file]));
  const [codec, width, height] = text.trim().split(",");
  return { codec, width: Number(width), height: Number(height) };
}
async function pixel(file: string, x: number, y: number) {
  const bytes = await run(["ffmpeg", "-v", "error", "-i", file, "-vf", `format=rgb24,crop=1:1:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  return [...bytes.slice(0, 3)];
}
const near = (actual: number[], expected: number[]) => actual.every((v, i) => Math.abs(v - expected[i]) <= 12);

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "meta-prep-"));
  await run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=red:s=540x1440", "-f", "lavfi", "-i", "color=c=blue:s=540x1440", "-filter_complex", "[0]format=rgb24[a];[1]format=rgb24[b];[a][b]hstack", "-frames:v", "1", path.join(dir, "tall.png")]);
  await run(["ffmpeg", "-v", "error", "-i", path.join(dir, "tall.png"), "-frames:v", "1", "-q:v", "2", path.join(dir, "tall-in.jpg")]);
  await run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=green:s=1080x1350", "-frames:v", "1", path.join(dir, "four-five.png")]);
  await run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=white:s=1080x1920", "-frames:v", "1", path.join(dir, "story.png")]);
});
afterAll(async () => { if (dir) await rm(dir, { recursive: true, force: true }); });

/** A JPEG with an EXIF Orientation tag (6: shown turned 90° clockwise), as phones save portrait photos. */
async function withOrientation(source: string, out: string, orientation: number) {
  const jpeg = new Uint8Array(await Bun.file(source).arrayBuffer());
  const exif = new Uint8Array([0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, orientation, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
  await Bun.write(out, new Uint8Array([...jpeg.slice(0, 2), ...exif, ...jpeg.slice(2)]));
}


describe("JPEG for Meta", () => {
  test("3:4 is padded to 4:5 with each side's own colour", async () => {
    const out = path.join(dir, "tall.jpg");
    expect(await prepareMetaJpeg(path.join(dir, "tall.png"), out, { padTo45: true })).toEqual({ width: 1152, height: 1440, padded: 36 });
    expect(await probe(out)).toEqual({ codec: "mjpeg", width: 1152, height: 1440 });
    expect(near(await pixel(out, 5, 720), [255, 0, 0])).toBe(true);
    expect(near(await pixel(out, 1146, 720), [0, 0, 255])).toBe(true);
    // The picture itself is untouched: still red just inside the left strip, blue just inside the right.
    expect(near(await pixel(out, 40, 720), [255, 0, 0])).toBe(true);
    expect(near(await pixel(out, 1110, 720), [0, 0, 255])).toBe(true);
  });

  test("a 3:4 JPEG upload is padded the same way", async () => {
    const out = path.join(dir, "tall-out.jpg");
    expect(await prepareMetaJpeg(path.join(dir, "tall-in.jpg"), out, { padTo45: true })).toEqual({ width: 1152, height: 1440, padded: 36 });
    expect(near(await pixel(out, 5, 720), [255, 0, 0])).toBe(true);
    expect(near(await pixel(out, 1146, 720), [0, 0, 255])).toBe(true);
  });

  test("a phone photo stored sideways (EXIF) is turned upright, then padded by its real shape", async () => {
    // Stored 400 × 300 (left red, right blue); shown 300 × 400 with red on top.
    await run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=red:s=200x300", "-f", "lavfi", "-i", "color=c=blue:s=200x300", "-filter_complex", "[0]format=rgb24[a];[1]format=rgb24[b];[a][b]hstack", "-frames:v", "1", "-q:v", "2", path.join(dir, "side.jpg")]);
    await withOrientation(path.join(dir, "side.jpg"), path.join(dir, "phone.jpg"), 6);
    const out = path.join(dir, "phone-out.jpg");
    expect(await prepareMetaJpeg(path.join(dir, "phone.jpg"), out, { padTo45: true })).toEqual({ width: 320, height: 400, padded: 10 });
    expect(await probe(out)).toEqual({ codec: "mjpeg", width: 320, height: 400 });
    expect(near(await pixel(out, 160, 20), [255, 0, 0])).toBe(true);
    expect(near(await pixel(out, 160, 380), [0, 0, 255])).toBe(true);
  });

  test("a large photo is made smaller first (at most 1440 × 1800 for the feed)", async () => {
    await run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=green:s=3000x4000", "-frames:v", "1", path.join(dir, "big.png")]);
    const out = path.join(dir, "big.jpg");
    expect(await prepareMetaJpeg(path.join(dir, "big.png"), out, { padTo45: true })).toEqual({ width: 1440, height: 1800, padded: 45 });
    expect(await probe(out)).toEqual({ codec: "mjpeg", width: 1440, height: 1800 });
  });

  test("4:5 stays as it is", async () => {
    const out = path.join(dir, "four-five.jpg");
    expect(await prepareMetaJpeg(path.join(dir, "four-five.png"), out, { padTo45: true })).toEqual({ width: 1080, height: 1350, padded: 0 });
    expect(await probe(out)).toEqual({ codec: "mjpeg", width: 1080, height: 1350 });
  });

  test("story images are not padded", async () => {
    const out = path.join(dir, "story.jpg");
    expect(await prepareMetaJpeg(path.join(dir, "story.png"), out, { padTo45: false })).toEqual({ width: 1080, height: 1920, padded: 0 });
    expect(await probe(out)).toEqual({ codec: "mjpeg", width: 1080, height: 1920 });
  });
});
