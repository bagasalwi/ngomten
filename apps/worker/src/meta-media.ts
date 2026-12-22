/**
 * Pictures for Meta's API: always JPEG, upright (a phone photo's EXIF rotation is applied), at most
 * 1440 × 1800 for the feed and 1080 × 1920 for Story (Meta's sizes; a 12-megapixel photo would
 * pass its 8 MB limit), and feed/carousel pictures taller than 4:5 widened to 4:5 (the API refuses
 * taller ones, while the designs render 3:4 at 1080 × 1440). The added strip on each side takes the
 * average colour of that side's outermost pixel column; nothing is cropped. A Facebook Page takes any
 * shape: its feed pictures keep theirs, at most 2048 px on the long side.
 */
const MIN_FEED_ASPECT = 0.8;
const FEED_MAX = { width: 1440, height: 1800 };
const STORY_MAX = { width: 1080, height: 1920 };
export const PAGE_MAX = { width: 2048, height: 2048 };

async function run(cmd: string[]): Promise<Uint8Array> {
  const proc = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const [out, err] = await Promise.all([new Response(proc.stdout).arrayBuffer(), new Response(proc.stderr).text()]);
  if ((await proc.exited) !== 0) throw new Error(`${cmd[0]} failed: ${err.trim().split("\n").pop() || "unknown error"}`);
  return new Uint8Array(out);
}

/** The picture's size as shown: ffmpeg turns a picture with an EXIF rotation upright when decoding. */
async function size(file: string): Promise<{ width: number; height: number }> {
  const text = new TextDecoder().decode(await run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-read_intervals", "%+#1", "-show_entries", "frame=width,height:frame_side_data=rotation", "-of", "json", file]));
  let frame: { width?: number; height?: number; side_data_list?: Array<{ rotation?: number }> } | undefined;
  try { frame = JSON.parse(text).frames?.[0]; } catch { frame = undefined; }
  const width = Number(frame?.width), height = Number(frame?.height);
  if (!width || !height) throw new Error(`Ukuran gambar tidak terbaca (${file}).`);
  const rotation = Math.abs(Number(frame?.side_data_list?.find((item) => item.rotation != null)?.rotation) || 0) % 180;
  return rotation === 90 ? { width: height, height: width } : { width, height };
}

const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);

/** The average colour of one pixel column, as an ffmpeg colour (0xRRGGBB). */
async function columnColour(file: string, x: string): Promise<string> {
  const bytes = await run(["ffmpeg", "-v", "error", "-i", file, "-vf", `format=rgb24,crop=1:ih:${x}:0`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  const pixels = Math.floor(bytes.length / 3);
  if (!pixels) throw new Error(`Warna tepi gambar tidak terbaca (${file}).`);
  const sum = [0, 0, 0];
  for (let i = 0; i < pixels * 3; i++) sum[i % 3] += bytes[i];
  return `0x${sum.map((total) => Math.round(total / pixels).toString(16).padStart(2, "0")).join("")}`;
}

export async function prepareMetaJpeg(inputPath: string, outputPath: string, opts: { padTo45: boolean; max?: { width: number; height: number } }): Promise<{ width: number; height: number; padded: number }> {
  const shown = await size(inputPath);
  const tall = opts.padTo45 && shown.width / shown.height < MIN_FEED_ASPECT - 0.001;
  const max = opts.max ?? (opts.padTo45 ? FEED_MAX : STORY_MAX);
  // The padded canvas (not the picture) is what has to fit for a tall feed picture.
  const scale = Math.min(1, max.width / (tall ? shown.height * MIN_FEED_ASPECT : shown.width), max.height / shown.height);
  const width = scale < 1 ? even(shown.width * scale) : shown.width;
  const height = scale < 1 ? even(shown.height * scale) : shown.height;
  const filters = scale < 1 ? [`scale=${width}:${height}:flags=lanczos`] : [];
  let targetWidth = width;
  let padded = 0;
  if (tall) {
    targetWidth = Math.ceil((height * MIN_FEED_ASPECT) / 2) * 2;
    padded = Math.floor((targetWidth - width) / 2);
    const [left, right] = await Promise.all([columnColour(inputPath, "0"), columnColour(inputPath, "iw-1")]);
    filters.push("format=rgb24", `pad=${width + padded}:ih:${padded}:0:color=${left}`, `pad=${targetWidth}:ih:0:0:color=${right}`);
  }
  const filter = filters.length ? ["-vf", filters.join(",")] : [];
  await run(["ffmpeg", "-v", "error", "-y", "-i", inputPath, ...filter, "-frames:v", "1", "-q:v", "2", "-pix_fmt", "yuvj420p", "-f", "image2", "-c:v", "mjpeg", outputPath]);
  return { width: targetWidth, height, padded };
}
