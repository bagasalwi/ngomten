/**
 * Pictures for Meta's API: always JPEG, and feed/carousel pictures taller than 4:5 widened to 4:5
 * (the API refuses taller ones, while the designs render 3:4 at 1080 × 1440). The added strip on
 * each side takes the average colour of that side's outermost pixel column; nothing is cropped or
 * scaled down. Story pictures are converted only.
 */
const MIN_FEED_ASPECT = 0.8;

async function run(cmd: string[]): Promise<Uint8Array> {
  const proc = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const [out, err] = await Promise.all([new Response(proc.stdout).arrayBuffer(), new Response(proc.stderr).text()]);
  if ((await proc.exited) !== 0) throw new Error(`${cmd[0]} failed: ${err.trim().split("\n").pop() || "unknown error"}`);
  return new Uint8Array(out);
}

async function size(file: string): Promise<{ width: number; height: number }> {
  const text = new TextDecoder().decode(await run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file]));
  const [width, height] = text.trim().split(",").map(Number);
  if (!width || !height) throw new Error(`Ukuran gambar tidak terbaca (${file}).`);
  return { width, height };
}

/** The average colour of one pixel column, as an ffmpeg colour (0xRRGGBB). */
async function columnColour(file: string, x: string): Promise<string> {
  const bytes = await run(["ffmpeg", "-v", "error", "-i", file, "-vf", `format=rgb24,crop=1:ih:${x}:0`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  const pixels = Math.floor(bytes.length / 3);
  if (!pixels) throw new Error(`Warna tepi gambar tidak terbaca (${file}).`);
  const sum = [0, 0, 0];
  for (let i = 0; i < pixels * 3; i++) sum[i % 3] += bytes[i];
  return `0x${sum.map((total) => Math.round(total / pixels).toString(16).padStart(2, "0")).join("")}`;
}

export async function prepareMetaJpeg(inputPath: string, outputPath: string, opts: { padTo45: boolean }): Promise<{ width: number; height: number; padded: number }> {
  const { width, height } = await size(inputPath);
  let filter: string[] = [];
  let targetWidth = width;
  let padded = 0;
  if (opts.padTo45 && width / height < MIN_FEED_ASPECT - 0.001) {
    targetWidth = Math.ceil((height * MIN_FEED_ASPECT) / 2) * 2;
    padded = (targetWidth - width) / 2;
    const [left, right] = await Promise.all([columnColour(inputPath, "0"), columnColour(inputPath, "iw-1")]);
    filter = ["-vf", `format=rgb24,pad=${width + padded}:ih:${padded}:0:color=${left},pad=${targetWidth}:ih:0:0:color=${right}`];
  }
  await run(["ffmpeg", "-v", "error", "-y", "-i", inputPath, ...filter, "-frames:v", "1", "-q:v", "2", "-pix_fmt", "yuvj420p", "-f", "image2", "-c:v", "mjpeg", outputPath]);
  return { width: targetWidth, height, padded };
}
