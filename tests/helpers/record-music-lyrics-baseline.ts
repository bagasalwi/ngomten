/**
 * Existing Music outputs (configs written before lyric fonts, karaoke romaji and the card title):
 * the ASS document libass burns, the preview lyric block at several playhead times and the static
 * card HTML, hashed. Recorded from 5596b9f so later changes prove old outputs render the same:
 *   bun tests/helpers/record-music-lyrics-baseline.ts <out.json>
 * With `pixels`, a short MP4 of a Japanese line in the default font (libass falls back to a system
 * font for the glyphs Inter lacks) is decoded and hashed too; that depends on the machine's ffmpeg
 * and fonts, so it is compared only with MUSIC_LYRICS_PIXEL_BASELINE=1 where it was recorded.
 */
import { createHash } from "node:crypto";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildAssDocument, effectiveLyricLines, musicLyricsAssOptions, musicLyricsAssStyle, musicLyricsBlockHtml, renderMusicLyricsHtml, resolveMusicLyrics,
} from "../../packages/template-engine/src";
import { MOKULTUR, mokulturUrlAssets } from "./mokultur-brand";
import { withWholeInter } from "./legacy-google-fonts";

const sha = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");

const LATIN = [{ start: 0, end: 1.5, text: "Sayonara dake datta" }, { start: 1.5, end: 3, text: "Sono hitokoto de" }];
const JAPANESE = [
  { start: 0.4, end: 2.2, text: "「さよなら」だけだった", romanized: "\"Sayonara\" dake datta", translation: "Hanya \"selamat tinggal\"" },
  { start: 2.2, end: 4, text: "その一言で全てが分かった", romanized: "Sono hitokoto de subete ga wakatta", translation: "Dengan satu kata itu aku mengerti segalanya" },
];
const WORDS = [
  { start: 0.2, end: 2.4, text: "夜に駆ける", romanized: "Yoru ni kakeru", words: [{ start: 0.3, end: 0.8, text: "夜" }, { start: 0.8, end: 1.1, text: "に" }, { start: 1.3, end: 1.8, text: "駆" }, { start: 1.8, end: 2.1, text: "け" }, { start: 2.1, end: 2.3, text: "る" }] },
  { start: 2.4, end: 4, text: "Sunset in my eyes", words: [{ start: 2.5, end: 2.9, text: "Sunset" }, { start: 3, end: 3.2, text: "in" }, { start: 3.2, end: 3.5, text: "my" }, { start: 3.5, end: 3.9, text: "eyes" }] },
];
const LONG = [{ start: 0, end: 4, text: "沈むように溶けてゆくように二人だけの空が広がる夜に君の手を取って走り出した", romanized: "Shizumu you ni tokete yuku you ni futari dake no sora ga hirogaru yoru ni" }];

export function musicLyricsCases(): Array<{ name: string; config: Record<string, any> }> {
  const base = { songTitle: "夜に駆ける", songArtist: "YOASOBI", creditLine: "© Sony Music · Lirik: LRCLIB" };
  const cases: ReturnType<typeof musicLyricsCases> = [];
  for (const [set, lines] of Object.entries({ latin: LATIN, japanese: JAPANESE, words: WORDS, long: LONG })) {
    for (const karaoke of [true, false]) {
      for (const [show, extra] of Object.entries({ both: {}, none: { lyricsShowRomanized: false, lyricsShowTranslation: false } })) {
        cases.push({ name: `${set}/${karaoke ? "karaoke" : "plain"}/${show}`, config: { ...base, lyricsKaraoke: karaoke, ...extra, lyrics: { status: "ready", lines } } });
      }
    }
  }
  const styled = { lyricsBox: true, lyricsUppercase: true, lyricsBold: false, lyricsFontSize: 80, lyricsPosition: "top", lyricsMarginV: 300, lyricsSecondaryScale: 0.5, lyricsOffsetSeconds: 0.3 };
  cases.push({ name: "japanese/styled", config: { ...base, ...styled, lyrics: { status: "ready", lines: JAPANESE } } });
  cases.push({ name: "words/styled", config: { ...base, ...styled, lyrics: { status: "ready", lines: WORDS } } });
  cases.push({ name: "headline-in-song-title", config: { ...base, songTitle: "Fatima, Salah Satu Opening Yang Entah Kenapa Feelsnya Ngena banget..", songArtist: "Kanako Itou", lyrics: { status: "ready", lines: JAPANESE } } });
  return cases;
}

const run = async (args: string[]) => {
  const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(child.stdout).arrayBuffer(), new Response(child.stderr).text(), child.exited]);
  if (code) throw new Error(`${args[0]} failed: ${err}`);
  return Buffer.from(out);
};

export async function recordMusicLyricsBaseline(options: { pixels?: boolean } = {}): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const assets = mokulturUrlAssets();
  for (const { name, config } of musicLyricsCases()) {
    const c = resolveMusicLyrics(config, MOKULTUR);
    const lines = effectiveLyricLines(c, 4);
    out[`${name}/ass`] = sha(buildAssDocument(lines, musicLyricsAssStyle(c), musicLyricsAssOptions(c)));
    for (const time of [0.25, 0.6, 1.0, 1.55, 2.0, 2.3, 3.3]) out[`${name}/preview@${time}`] = sha(musicLyricsBlockHtml(c, lines, time));
    out[`${name}/card`] = sha(withWholeInter(renderMusicLyricsHtml({ ...c, lyrics: { status: "ready", lines: [] } }, assets)));
  }
  if (options.pixels) {
    const { prepareMusicLyricsRender } = await import("../../apps/video-renderer/src/music-lyrics");
    const dir = await mkdtemp(join(tmpdir(), "music-lyrics-baseline-"));
    const input = join(dir, "input.mp4"), overlay = join(dir, "overlay.png"), output = join(dir, "out.mp4");
    await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0x334455:s=1080x1920:r=30:d=4", "-f", "lavfi", "-i", "sine=frequency=440:duration=4", "-c:v", "libx264", "-preset", "ultrafast", "-threads", "1", "-c:a", "aac", "-shortest", input]);
    await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black@0:s=1080x1920,format=rgba", "-frames:v", "1", overlay]);
    for (const name of ["japanese/karaoke/both", "words/karaoke/both"]) {
      const config = resolveMusicLyrics(musicLyricsCases().find((item) => item.name === name)!.config, MOKULTUR);
      const args = await prepareMusicLyricsRender({ input, isVideo: true, overlay, output, tmpDir: dir, config, duration: 3, crf: 23, preset: "ultrafast" });
      await run(["ffmpeg", "-threads", "1", "-filter_complex_threads", "1", ...args]);
      out[`pixels/${name}`] = sha(await run(["ffmpeg", "-v", "error", "-i", output, "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"]));
      out[`pixels/${name}/ass`] = sha(await readFile(join(dir, "lyrics.ass")));
    }
  }
  return out;
}

if (import.meta.main) {
  const result = await recordMusicLyricsBaseline({ pixels: process.argv.includes("--pixels") });
  const file = process.argv.find((arg) => arg.endsWith(".json"));
  if (file) await writeFile(file, JSON.stringify(result, null, 2));
  console.log(`${Object.keys(result).length} hashes${file ? ` → ${file}` : ""}`);
}
