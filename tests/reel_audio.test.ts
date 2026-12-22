import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { musicGainAt, musicSecond, REEL_AUDIO_DEFAULTS, REEL_MUSIC_DEFAULTS, reelAudioUntouched, resolveReelAudio, sourceGainAt, validateReelAudio, type ReelAudio } from "../packages/template-engine/src/reel-audio";
import { withReelAudio } from "../apps/video-renderer/src/audio";
import { withPieces } from "../apps/video-renderer/src/pieces";

/** The reel's sound (tahap 7): settings, what the preview plays, and the render through real ffmpeg. */
const music = (extra = {}) => ({ assetId: "ast_song", ...REEL_MUSIC_DEFAULTS, ...extra });
const audio = (extra: Partial<ReelAudio> = {}): ReelAudio => ({ ...REEL_AUDIO_DEFAULTS, ...extra });

describe("settings", () => {
  test("absent, empty or broken settings leave the sound alone", () => {
    for (const input of [undefined, null, {}, { volume: "x" }, { music: { assetId: "../x" } }]) expect(reelAudioUntouched(resolveReelAudio(input))).toBe(true);
    expect(resolveReelAudio({ volume: 60, music: { assetId: "a" } })).toEqual({ volume: 60, muted: false, fadeIn: 0, fadeOut: 0, music: { assetId: "a", ...REEL_MUSIC_DEFAULTS } });
  });
  test("what cannot be is said in words", () => {
    expect(validateReelAudio({ volume: 201 })).toBe("Volume video harus 0–200%.");
    expect(validateReelAudio({ fadeOut: 11 })).toBe("Fade video harus 0–10 detik.");
    expect(validateReelAudio({ music: { assetId: "a", volume: -1 } })).toBe("Volume musik harus 0–200%.");
    expect(validateReelAudio({ music: { assetId: "a b" } })).toContain("Pilih ulang musiknya");
    expect(validateReelAudio({ music: { assetId: "a", start: -2 } })).toContain("Mulai musik");
    expect(validateReelAudio({ muted: true, music: music() })).toBeNull();
  });
});

describe("the preview's gains", () => {
  test("volume, mute and fades", () => {
    expect(sourceGainAt(audio({ volume: 50 }), 5, 10)).toBe(0.5);
    expect(sourceGainAt(audio({ muted: true }), 5, 10)).toBe(0);
    const faded = audio({ fadeIn: 2, fadeOut: 4 });
    expect([0, 1, 5, 8, 10].map((t) => sourceGainAt(faded, t, 10))).toEqual([0, 0.5, 1, 0.5, 0]);
  });
  test("music steps back only while the video is heard", () => {
    const set = audio({ music: music({ volume: 50, fadeIn: 0, fadeOut: 0 }) });
    expect(musicGainAt(set, 5, 10, false)).toBe(0.5);
    expect(musicGainAt(set, 5, 10, true)).toBeCloseTo(0.15);
    expect(musicGainAt({ ...set, muted: true }, 5, 10, true)).toBe(0.5);
    expect(musicGainAt(audio({ music: music({ volume: 50, fadeIn: 0, fadeOut: 0, duck: false }) }), 5, 10, true)).toBe(0.5);
    expect(musicGainAt(audio(), 5, 10, false)).toBe(0);
  });
  test("where the song is: from its start second, again from the top when it loops", () => {
    expect(musicSecond(music({ start: 20 }), 5, 60)).toBe(25);
    expect(musicSecond(music({ start: 50 }), 15, 60)).toBe(5);
    expect(musicSecond(music({ start: 50, loop: false }), 15, 60)).toBeNull();
  });
});

const run = async (args: string[]) => {
  const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(child.stdout).arrayBuffer(), new Response(child.stderr).text(), child.exited]);
  if (code) throw new Error(`${args[0]} failed: ${err.slice(-1500)}`);
  return Buffer.from(out);
};
let dir = "", voice = "", silent = "", song = "", over = "";
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "reel-audio-"));
  voice = join(dir, "voice.mp4"); silent = join(dir, "silent.mp4"); song = join(dir, "song.mp3"); over = join(dir, "over.png");
  const picture = ["-f", "lavfi", "-i", "color=c=0x204060:s=160x90:r=30:d=6"], x264 = ["-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"];
  // A "voice" (300 Hz) only in seconds 2–4; the song is 3000 Hz, three seconds long.
  await run(["ffmpeg", "-y", "-v", "error", ...picture, "-f", "lavfi", "-i", "sine=frequency=300:duration=6", "-af", "volume=4,volume=0:enable='lt(t,2)+gte(t,4)'", ...x264, "-c:a", "aac", voice]);
  await run(["ffmpeg", "-y", "-v", "error", ...picture, ...x264, silent]);
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=3000:duration=3", "-af", "volume=4", song]);
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black@0:s=160x90,format=rgba", "-frames:v", "1", over]);
});
afterAll(async () => { await rm(dir, { recursive: true, force: true }); });

const command = (input: string, output: string, map = "0:a?") => ["-y", "-i", input, "-i", over, "-filter_complex", "[0:v][1:v]overlay=0:0[out]", "-map", "[out]", "-map", map, "-t", "6",
  "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", output];
/** Mean loudness (dB) around one of the two tones in a part of a file. */
async function tone(file: string, hertz: number, start: number, length: number) {
  const child = Bun.spawn(["ffmpeg", "-hide_banner", "-ss", String(start), "-t", String(length), "-i", file, "-af", `bandpass=f=${hertz}:width_type=h:w=200,bandpass=f=${hertz}:width_type=h:w=200,volumedetect`, "-vn", "-f", "null", "-"], { stderr: "pipe", stdout: "ignore" });
  return Number(/mean_volume: (-?[\d.]+) dB/.exec(await new Response(child.stderr).text())?.[1] ?? "-120");
}
const seconds = async (file: string) => JSON.parse((await run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,duration", "-of", "json", file])).toString()).streams.map((s: any) => [s.codec_type, Math.round(Number(s.duration) * 10) / 10]);
let made = 0;
async function render(set: ReelAudio, input = voice, hasAudio = true) {
  const out = join(dir, `out-${made++}.mp4`);
  await run(["ffmpeg", "-v", "error", ...withReelAudio(command(input, out), { audio: set, duration: 6, hasAudio, musicPath: song })]);
  return out;
}

describe("the render", () => {
  test("untouched settings return the very same command", () => {
    const args = command(voice, "x.mp4");
    expect(withReelAudio(args, { audio: audio(), duration: 6, hasAudio: true })).toBe(args);
  });

  test("muted is silent, half is quieter, and the track stays as long as the picture", async () => {
    const [plain, half, muted] = [await render(audio({ volume: 101 })), await render(audio({ volume: 50 })), await render(audio({ muted: true }))];
    const loud = await tone(plain, 300, 2.3, 1.4);
    expect(loud - await tone(half, 300, 2.3, 1.4)).toBeGreaterThan(4);
    expect(await tone(muted, 300, 2.3, 1.4)).toBeLessThan(-70);
    expect(await seconds(muted)).toEqual([["video", 6], ["audio", 6]]);
  }, 60_000);

  test("fades: quiet at the ends, full in the middle", async () => {
    const out = await render(audio({ muted: true, music: music({ volume: 100, fadeIn: 2, fadeOut: 2 }) }));
    const middle = await tone(out, 3000, 2.6, 0.8);
    expect(middle - await tone(out, 3000, 0, 0.3)).toBeGreaterThan(10);
    expect(middle - await tone(out, 3000, 5.7, 0.3)).toBeGreaterThan(10);
  }, 60_000);

  test("music under a voice: it steps back while the voice speaks and returns after", async () => {
    const set = (duck: boolean) => audio({ music: music({ volume: 60, fadeIn: 0, fadeOut: 0, duck }) });
    const ducked = await render(set(true)), flat = await render(set(false));
    const before = await tone(ducked, 3000, 0.5, 1), during = await tone(ducked, 3000, 2.5, 1.2), after = await tone(ducked, 3000, 5.2, 0.7);
    expect(before - during).toBeGreaterThan(6);
    expect(Math.abs(before - after)).toBeLessThan(3);
    expect(Math.abs(await tone(flat, 3000, 0.5, 1) - await tone(flat, 3000, 2.5, 1.2))).toBeLessThan(2);
    expect(await tone(ducked, 300, 2.5, 1.2)).toBeGreaterThan(-25);
  }, 60_000);

  test("a short song loops, or ends when it should not", async () => {
    const set = (loop: boolean) => audio({ muted: true, music: music({ volume: 100, start: 1, loop, fadeIn: 0, fadeOut: 0 }) });
    expect(await tone(await render(set(true)), 3000, 4.5, 1)).toBeGreaterThan(-30);
    const once = await render(set(false));
    expect(await tone(once, 3000, 0.5, 1)).toBeGreaterThan(-30);
    expect(await tone(once, 3000, 3, 2.5)).toBeLessThan(-70);
    expect(await seconds(once)).toEqual([["video", 6], ["audio", 6]]);
  }, 60_000);

  test("a song that starts late and loops: right length, and its fade-out is there", async () => {
    // Three-second song from its second 2 under six seconds: it starts over twice.
    for (const [set, input, hasAudio] of [[audio({ muted: true, music: music({ volume: 100, start: 2, fadeIn: 0, fadeOut: 2 }) }), voice, true], [audio({ music: music({ volume: 100, start: 2, fadeIn: 0, fadeOut: 2, duck: false }) }), voice, true]] as const) {
      const out = join(dir, `late-${made++}.mp4`);
      const child = Bun.spawn(["ffmpeg", "-hide_banner", ...withReelAudio(command(input, out), { audio: set, duration: 6, hasAudio, musicPath: song })], { stderr: "pipe", stdout: "ignore" });
      const log = await new Response(child.stderr).text();
      expect(log).not.toMatch(/non.?monoton/i);
      expect(await seconds(out)).toEqual([["video", 6], ["audio", 6]]);
      expect(await tone(out, 3000, 2.4, 0.4)).toBeGreaterThan(-25);
      expect(await tone(out, 3000, 2.4, 0.4) - await tone(out, 3000, 5.8, 0.2)).toBeGreaterThan(10);
    }
  }, 60_000);

  test("a voice track that starts after the picture stays where it was", async () => {
    const late = join(dir, "late.mp4"), out = join(dir, "late-out.mp4");
    await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0x204060:s=160x90:r=30:d=6", "-itsoffset", "1", "-f", "lavfi", "-i", "sine=frequency=300:duration=3", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", late]);
    await run(["ffmpeg", "-v", "error", ...withReelAudio(command(late, out), { audio: audio({ volume: 90 }), duration: 6, hasAudio: true })]);
    expect(await tone(out, 300, 0.1, 0.7)).toBeLessThan(-50);
    expect(await tone(out, 300, 1.3, 2)).toBeGreaterThan(-35);
    const pieces = [{ start: 0, end: 2 }, { start: 3, end: 4 }];
    const cut = ["-y", "-t", "2", ...command(late, out).slice(1)].map((arg) => (arg === "6" ? "3" : arg));
    await run(["ffmpeg", "-y", "-v", "error", ...withPieces(cut, { input: late, pieces, hasAudio: true })]);
    expect(await tone(out, 300, 0.1, 0.7)).toBeLessThan(-50);
    expect(await tone(out, 300, 1.2, 0.7)).toBeGreaterThan(-35);
  }, 60_000);

  test("a video without sound, a still's silent track, and joined pieces", async () => {
    const out = await render(audio({ music: music({ volume: 100 }) }), silent, false);
    expect(await tone(out, 3000, 2, 2)).toBeGreaterThan(-30);
    // A still: the design maps its own silent input.
    const still = withReelAudio(command(voice, "x.mp4", "2:a"), { audio: audio({ music: music() }), duration: 6, hasAudio: false, musicPath: song });
    expect(still[still.indexOf("-filter_complex") + 1]).not.toContain("[2:a]asetpts=PTS-STARTPTS,aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=6,atrim=0:6,volume=1");
    // Pieces first, then the sound: muting must not leave the joined sound unread.
    const pieces = [{ start: 2, end: 4 }, { start: 0, end: 1 }];
    const args = ["-y", "-ss", "2", "-t", "2", ...command(voice, join(dir, "pieces.mp4")).slice(1)].map((arg) => (arg === "6" ? "3" : arg));
    for (const set of [audio({ muted: true }), audio({ fadeOut: 1, music: music({ volume: 80 }) })]) {
      await run(["ffmpeg", "-v", "error", ...withReelAudio(withPieces(args, { input: voice, pieces, hasAudio: true }), { audio: set, duration: 3, hasAudio: true, musicPath: song })]);
      expect(await seconds(join(dir, "pieces.mp4"))).toEqual([["video", 3], ["audio", 3]]);
    }
  }, 60_000);
});
