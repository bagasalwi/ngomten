import fs from "node:fs/promises";
import { toolPath } from "@mokusocial/shared/src/platform";
import { runBoundedProcess, type BoundedProcessOptions } from "./process";

/** ffmpeg binary (FFMPEG_PATH, else the desktop app's copy, else PATH). */
export function ffmpegBinary(env: Record<string, string | undefined> = process.env): string {
  return toolPath("ffmpeg", env);
}

/**
 * Extract the first audio stream as 16 kHz mono (what Whisper models expect).
 * `wav` is PCM for whisper.cpp; `flac` is lossless and about half the size for API uploads.
 */
export async function extractAudio(input: string, output: string, format: "wav" | "flac", options: BoundedProcessOptions = {}): Promise<void> {
  const codec = format === "wav" ? ["-c:a", "pcm_s16le", "-f", "wav"] : ["-c:a", "flac", "-f", "flac"];
  try {
    await runBoundedProcess(ffmpegBinary(), [
      "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-threads", "1",
      "-i", input, "-map", "0:a:0", "-vn", "-ac", "1", "-ar", "16000", ...codec, output,
    ], { niceness: 10, ...options });
  } catch (error: any) {
    if (/matches no streams|does not contain any stream|Stream map '0:a:0'/i.test(error?.message ?? "")) {
      throw new Error("Media ini tidak memiliki trek audio untuk ditranskripsi.");
    }
    throw error;
  }
  const stat = await fs.stat(output);
  if (stat.size < 1024) throw new Error("Audio hasil ekstraksi kosong.");
}

/** Seconds of 16 kHz mono 16-bit PCM in a WAV file (44-byte header). */
export function wavDurationSeconds(bytes: number): number {
  return Math.max(0, (bytes - 44) / 32_000);
}
