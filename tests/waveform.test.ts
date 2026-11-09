import { describe, expect, test } from "bun:test";
import { peaksFromPcm, waveformArgs, WAVEFORM_STEP } from "../apps/web/src/lib/server/waveform";
import { StoragePath } from "../packages/storage/src";

/** The editor timeline's audio wave (9 Nov 2026): peaks from PCM, the ffmpeg command, the cache key. */
describe("gelombang suara", () => {
  test("peaks: the loudest sample per step, 0–1, with the audio's length", () => {
    // 4000 Hz mono: 0.1 s of a quiet sine-ish ramp, then 0.1 s of loud samples, then silence.
    const rate = 4000, samples = Math.round(rate * 0.3);
    const pcm = Buffer.alloc(samples * 2);
    for (let i = 0; i < samples; i++) {
      const t = i / rate;
      const value = t < 0.1 ? Math.round(3276 * Math.sin(i / 7)) : t < 0.2 ? (i % 2 ? 32767 : -32768) : 0;
      pcm.writeInt16LE(value, i * 2);
    }
    const wave = peaksFromPcm(pcm, rate, WAVEFORM_STEP);
    expect(wave.version).toBe(1);
    expect(wave.step).toBe(0.05);
    expect(wave.duration).toBe(0.3);
    expect(wave.peaks).toHaveLength(6);
    expect(wave.peaks[0]).toBeGreaterThan(0.05);
    expect(wave.peaks[0]).toBeLessThanOrEqual(0.1);
    expect(wave.peaks[2]).toBe(1);
    expect(wave.peaks[3]).toBe(1);
    expect(wave.peaks[4]).toBe(0);
    expect(wave.peaks[5]).toBe(0);
    expect(peaksFromPcm(Buffer.alloc(0)).peaks).toEqual([]);
  });
  test("the command reads only audio as mono PCM on stdout; the cache lives with the content", () => {
    const args = waveformArgs("/tmp/in.mp4");
    expect(args).toEqual(expect.arrayContaining(["-vn", "-ac", "1", "-f", "s16le", "pipe:1"]));
    expect(args.indexOf("-i")).toBeLessThan(args.indexOf("-vn"));
    expect(StoragePath.waveform("cnt_1", "ast_2")).toBe("content/cnt_1/waveforms/ast_2.json");
  });
});
