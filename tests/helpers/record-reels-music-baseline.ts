/**
 * Default-config renders of Reels Card and Music, hashed: the render inputs (overlay HTML, ffmpeg
 * filter, ASS options), the captured overlay PNGs and a short MP4 of each made with the real
 * capture + ffmpeg path. Used to prove select-to-resize left default output byte-identical:
 *   bun tests/helpers/record-reels-music-baseline.ts <out.json>
 */
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { captureReelsCard, reelsCardFfmpegArgs } from "../../apps/video-renderer/src/reels-card";
import { captureMusicLyrics, prepareMusicLyricsRender } from "../../apps/video-renderer/src/music-lyrics";
import { resolveReelsCard, resolveMusicLyrics } from "../../packages/template-engine/src";
import { renderAll } from "./record-mokultur-baseline";
import { withWholeInter } from "./legacy-google-fonts";
import { MOKULTUR, mokulturFileAssets } from "./mokultur-brand";
const { chromium } = createRequire(new URL("../../apps/video-renderer/package.json", import.meta.url))("playwright");

const sha = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const run = async (args: string[]) => {
  const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(child.stdout).arrayBuffer(), new Response(child.stderr).text(), child.exited]);
  if (code) throw new Error(`${args[0]} failed: ${err}`);
  return Buffer.from(out);
};
/** Decoded frames (not the container) so encoder metadata cannot hide or fake a difference. */
const frames = async (mp4: string) => sha(await run(["ffmpeg", "-v", "error", "-i", mp4, "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"]));

export async function recordReelsMusicBaseline(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(await renderAll(MOKULTUR))) if (/^(reels|music)\//.test(name)) out[`input/${name}`] = sha(withWholeInter(value));
  const dir = await mkdtemp(join(tmpdir(), "reels-music-baseline-"));
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const brand = await mokulturFileAssets();
  try {
    const input = join(dir, "input.mp4");
    await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=1280x720:r=30:d=3", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-c:v", "libx264", "-preset", "ultrafast", "-threads", "1", "-c:a", "aac", input]);
    const reels = resolveReelsCard({ headline: "Colorcode comeback di\nConstant Change tour! **Merra tetap menjadi pilihan**", source: "© COLORCODE" }, MOKULTUR);
    const logo = join(dir, "logo.png"), card = join(dir, "card.png"), reelsMp4 = join(dir, "reels.mp4");
    await captureReelsCard(browser, reels, {} as any, logo, card, brand);
    out["reels/logo.png"] = sha(await readFile(logo));
    out["reels/card.png"] = sha(await readFile(card));
    await run(["ffmpeg", "-threads", "1", "-filter_complex_threads", "1", ...reelsCardFfmpegArgs(input, true, logo, card, reelsMp4, reels, 2, 23, "ultrafast")]);
    out["reels/mp4-frames"] = await frames(reelsMp4);
    const lines = [{ start: 0, end: 1.5, text: "Sayonara dake datta" }, { start: 1.5, end: 3, text: "Sono hitokoto de" }];
    const music = resolveMusicLyrics({ songTitle: "Sparkle", songArtist: "RADWIMPS", songAlbum: "Your Name", creditLine: "© RADWIMPS · Lirik: LRCLIB", lyrics: { status: "ready", lines } }, MOKULTUR);
    const overlay = join(dir, "music.png"), musicMp4 = join(dir, "music.mp4");
    await captureMusicLyrics(browser, music, overlay, brand);
    out["music/overlay.png"] = sha(await readFile(overlay));
    const args = await prepareMusicLyricsRender({ input, isVideo: true, overlay, output: musicMp4, tmpDir: dir, config: music, duration: 2, crf: 23, preset: "ultrafast" });
    out["music/ass"] = sha(await readFile(join(dir, "lyrics.ass")));
    await run(["ffmpeg", "-threads", "1", "-filter_complex_threads", "1", ...args]);
    out["music/mp4-frames"] = await frames(musicMp4);
  } finally { await browser.close(); }
  return out;
}

if (import.meta.main) {
  const result = await recordReelsMusicBaseline();
  const file = process.argv[2];
  if (file) await writeFile(file, JSON.stringify(result, null, 2));
  console.log(`${Object.keys(result).length} hashes${file ? ` → ${file}` : ""}`);
}
