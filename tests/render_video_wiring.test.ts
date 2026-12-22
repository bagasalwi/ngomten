import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * renderVideo from a saved config to the stored MP4 and its cover, with the database faked and the
 * storage in a temp folder: the parts between the pieces the other render tests cover one by one
 * (which seconds are read, whose times move, what is stored). The source changes colour every two
 * seconds, red, green, blue, with a tone under all of it.
 */
const dir = await mkdtemp(join(tmpdir(), "render-wiring-"));
process.env.STORAGE_LOCAL_DIR = dir;
process.env.STORAGE_SETTINGS_FILE = join(dir, "settings.json");
process.env.RENDER_NODES = "off";
const { useFakeDb } = await import("./helpers/fake-db");
const { schema } = await import("../packages/database/src");
const { getStorageProvider, LocalStorageProvider } = await import("../packages/storage/src");
const { renderVideo } = await import("../apps/video-renderer/src/render");
const { makeLayer } = await import("../packages/template-engine/src");

const run = async (args: string[]) => {
  const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(child.stdout).arrayBuffer(), new Response(child.stderr).text(), child.exited]);
  if (code) throw new Error(`${args[0]} failed: ${err.slice(-1500)}`);
  return Buffer.from(out);
};
let output: any = null;
const asset = { id: "ast_v", contentId: "cnt", outputId: null, role: "source", type: "video", mimeType: "video/mp4", storageKey: "content/cnt/source/v.mp4", originalFilename: "v.mp4", width: 640, height: 360, duration: 6, metadata: {} };
const assets: any[] = [asset];
const { writes } = useFakeDb((table) => table === schema.contentOutputs ? [output] : table === schema.contents ? [{ title: "Uji", workspaceId: null }] : table === schema.mediaAssets ? assets : []);
const stored = (key: string) => (getStorageProvider() as InstanceType<typeof LocalStorageProvider>).getAbsoluteFilePath(key);

beforeAll(async () => {
  const file = stored(asset.storageKey);
  if (!file.startsWith(dir)) throw new Error(`the test storage is not the temp folder: ${file}`);
  await mkdir(join(file, ".."), { recursive: true });
  const colour = (c: string) => ["-f", "lavfi", "-i", `color=c=${c}:s=640x360:r=30:d=2`];
  await run(["ffmpeg", "-y", "-v", "error", ...colour("0xFF0000"), ...colour("0x00FF00"), ...colour("0x0000FF"), "-f", "lavfi", "-i", "sine=frequency=440:duration=6",
    "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1[v]", "-map", "[v]", "-map", "3:a", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", file]);
});
afterAll(async () => {
  const { renderBrowserPool } = await import("../apps/image-renderer/src/browser");
  await (renderBrowserPool as any).close?.();
  await rm(dir, { recursive: true, force: true });
});

const name = ([r, g, b]: number[]) => (r > 150 && g < 90 && b < 90 ? "red" : g > 150 && r < 110 && b < 110 ? "green" : b > 150 && r < 90 && g < 90 ? "blue" : `${r},${g},${b}`);
async function colourAt(file: string, seconds: number, x: number, y: number) {
  const pixels = await run(["ffmpeg", "-v", "error", ...(file.endsWith(".mp4") ? ["-ss", String(seconds)] : []), "-i", file, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
  const i = (y * 1080 + x) * 3;
  return name([pixels[i], pixels[i + 1], pixels[i + 2]]);
}
/** One render: the MP4, its cover and the asset rows it stored. */
async function render(config: Record<string, unknown>, templateId: string) {
  writes.length = 0;
  output = { id: "out", contentId: "cnt", type: "video", name: "Uji", templateId, templateVersion: 1, status: "draft", config: { headline: "Judul uji", category: "UJI", source: "Uji", mediaAssetId: "ast_v", exportQuality: { crf: 30, preset: "ultrafast" }, ...config } };
  const result = await renderVideo("out");
  const rows = writes.filter((w) => w.kind === "insert" && w.table === schema.mediaAssets).map((w) => w.data as any);
  const cover = rows.find((row) => row.role === "cover");
  return { mp4: stored(result.storageKey), video: rows.find((row) => row.role === "render"), cover: cover ? stored(cover.storageKey) : "" };
}
const CUT = { mediaTrimStart: 2, mediaTrimEnd: 4, cover: { mode: "frame", timeSeconds: 3 } };
const floating = { version: 1, format: "9:16", background: "#000000", layers: [
  makeLayer("video", { x: 0, y: 0, w: 1080, h: 1920 }, "v"),
  makeLayer("glass", { group: "Kartu", x: 56, y: 1020, w: 968, h: 460, blur: 0 }, "g"),
  makeLayer("text", { group: "Kartu", bind: "title", x: 112, y: 1166, w: 856, h: 218 }, "t"),
] };
/** The designs, with a point where their video is drawn. */
const DESIGNS: Array<[string, string, Record<string, unknown>, number, number]> = [
  ["Classic White", "tmpl_classic_white_reels", { layoutStyle: "classic-white" }, 540, 520],
  ["Reels Card", "tmpl_reels_card", { layoutStyle: "reels-card", mediaFit: "cover", cardVisible: false }, 540, 900],
  ["Highlight", "tmpl_highlight_reels", { layoutStyle: "highlight-reels" }, 540, 800],
  ["Kutipan + Gambar", "tmpl_kutipan_reels", { layoutStyle: "kutipan-reels" }, 540, 900],
  ["Lirik", "tmpl_song_lyrics", { layoutStyle: "song-lyrics", songTitle: "Lagu", creditLine: "Musik: Uji", mediaFit: "cover", cardVisible: false, lyrics: { status: "ready", lines: [] } }, 540, 700],
  ["Fakta", "tmpl_reels_facts", { layoutStyle: "reels-facts", facts: [{ title: "Satu", body: "", source: "Uji", seconds: null }, { title: "Dua", body: "", source: "Uji", seconds: null }] }, 540, 500],
  ["desain builder", "tmpl_layers_reel", { layoutStyle: "layers-reel", layerDoc: floating }, 540, 400],
];

describe("a cut video, design by design", () => {
  for (const [label, templateId, config, x, y] of DESIGNS) {
    test(label, async () => {
      const { mp4, video, cover } = await render({ ...config, ...CUT }, templateId);
      expect(video.duration).toBe(2);
      for (const at of [0, 1, 1.9]) expect({ at, colour: await colourAt(mp4, at, x, y) }).toEqual({ at, colour: "green" });
      // The cover: the frame picked at the source's second 3, which the reel plays at its second 1.
      expect(cover).not.toBe("");
      expect(await colourAt(cover, 0, x, y)).toBe("green");
    }, 90_000);
  }
});

describe("a video in pieces (Belah klip)", () => {
  // Blue, then red: another order than the source's.
  const PIECES = { mediaPieces: [{ start: 4.5, end: 6 }, { start: 0, end: 1 }], mediaTrimStart: 0, mediaTrimEnd: 6, cover: { mode: "frame", timeSeconds: 0.5 } };
  for (const [label, templateId, config, x, y] of DESIGNS) {
    test(label, async () => {
      const { mp4, video, cover } = await render({ ...config, ...PIECES }, templateId);
      expect(video.duration).toBe(2.5);
      for (const [at, colour] of [[0, "blue"], [1.4, "blue"], [1.6, "red"], [2.4, "red"]] as const) expect({ at, colour: await colourAt(mp4, at, x, y) }).toEqual({ at, colour });
      expect(await colourAt(cover, 0, x, y)).toBe("red");
    }, 90_000);
  }

  test("subtitles and a Reels Card's card stay on their picture", async () => {
    // Shown over the source's seconds 5–5.5: the reel's 0.5–1.
    const { mp4 } = await render({ layoutStyle: "reels-card", mediaFit: "cover", cardStartSeconds: 5, cardDurationSeconds: 0.5, logoType: "none", ...PIECES }, "tmpl_reels_card");
    const white = async (at: number) => {
      const pixels = await run(["ffmpeg", "-v", "error", "-ss", String(at), "-i", mp4, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
      let count = 0;
      for (let i = 0; i < pixels.length; i += 300) if (pixels[i] > 235 && pixels[i + 1] > 235 && pixels[i + 2] > 235) count++;
      return count > 500;
    };
    expect(await Promise.all([0.2, 0.75, 1.3, 2].map(white))).toEqual([false, true, false, false]);
  }, 90_000);
});

describe("a card torn apart by the order of the pieces", () => {
  test("a builder design's floating card shows in both parts", async () => {
    // From the source's second 3 to the end, in pieces 4–6 then 0–4: the reel's 0–2 and 5–6.
    const { mp4 } = await render({ layoutStyle: "layers-reel", layerCardStart: 3, layerCardDuration: null, mediaPieces: [{ start: 4, end: 6 }, { start: 0, end: 4 }], mediaTrimStart: 0, mediaTrimEnd: 6,
      layerDoc: { ...floating, layers: [floating.layers[0], makeLayer("rect", { group: "Kartu", x: 56, y: 1020, w: 968, h: 460, fill: "#FFFFFF" } as any, "s"), floating.layers[2]] } }, "tmpl_layers_reel");
    const white = async (at: number) => { const pixels = await run(["ffmpeg", "-v", "error", "-ss", String(at), "-i", mp4, "-frames:v", "1", "-vf", "crop=60:60:900:1040,scale=1:1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]); return Math.min(...pixels) > 200; };
    expect(await Promise.all([0.5, 1.8, 2.5, 4.5, 5.3].map(white))).toEqual([true, true, false, false, true]);
  }, 90_000);
});

describe("the reel's sound (config.audio)", () => {
  const song = { ...asset, id: "ast_song", type: "audio", mimeType: "audio/mpeg", storageKey: "content/cnt/source/song.mp3", originalFilename: "song.mp3" };
  const loudness = async (file: string, hertz: number) => {
    const child = Bun.spawn(["ffmpeg", "-hide_banner", "-i", file, "-af", `bandpass=f=${hertz}:width_type=h:w=200,bandpass=f=${hertz}:width_type=h:w=200,volumedetect`, "-vn", "-f", "null", "-"], { stderr: "pipe", stdout: "ignore" });
    return Number(/mean_volume: (-?[\d.]+) dB/.exec(await new Response(child.stderr).text())?.[1] ?? "-120");
  };
  // Three ways a design makes its command; the step itself is tested on its own (reel_audio.test.ts).
  test("the video muted under music", async () => {
    await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=3000:duration=1.5", "-af", "volume=4", stored(song.storageKey)]);
    assets.push(song);
    for (const [label, templateId, config] of DESIGNS.slice(0, 3)) {
      const { mp4, video } = await render({ ...config, mediaTrimStart: 1, mediaTrimEnd: 4, audio: { muted: true, music: { assetId: "ast_song", volume: 100 } } }, templateId);
      expect({ label, duration: video.duration, music: await loudness(mp4, 3000) > -30, voice: await loudness(mp4, 440) < -60 }).toEqual({ label, duration: 3, music: true, voice: true });
    }
    await expect(render({ layoutStyle: "classic-white", audio: { music: { assetId: "ast_gone" } } }, "tmpl_classic_white_reels")).rejects.toThrow("Pilih ulang musiknya");
  }, 180_000);
});
