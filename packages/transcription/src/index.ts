import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Transcript } from "@mokusocial/shared";
import type { StoredTranscriptionConfig } from "@mokusocial/database/src/transcription-config";
import { extractAudio, wavDurationSeconds } from "./audio";
import { transcribeWithOpenAiCompatible } from "./openai";
import { finalizeTranscriptLines, normalizeLanguage, type ChunkOptions } from "./parse";
import { transcribeWithWhisperLocal } from "./whisper-local";

export * from "./parse";
export { speechTranscriptId } from "./ids";
export { buildTranscriptionForm, transcribeWithOpenAiCompatible } from "./openai";
export { listLocalWhisperModels, resolveWhisperLocal, whisperCliArgs, DEFAULT_WHISPER_BIN, DEFAULT_WHISPER_MODELS_DIR } from "./whisper-local";
export { runBoundedProcess, processTimeoutMs } from "./process";
export { extractAudio } from "./audio";

export interface TranscribeOptions {
  /** Language hint ("id", "en", "ja"); falls back to the configured default, then auto-detect. */
  language?: string;
  signal?: AbortSignal;
  /** Settings to use; loaded from app_settings ("transcription") when omitted. */
  config?: StoredTranscriptionConfig;
  timeoutMs?: number;
  chunk?: ChunkOptions;
}

async function loadConfig(): Promise<StoredTranscriptionConfig> {
  // Lazy import keeps the parsers usable (and testable) without a database connection.
  const { getTranscriptionConfig } = await import("@mokusocial/database");
  return getTranscriptionConfig();
}

/**
 * Transcribe the audio of a media file into timed lines (word timings when the engine has them).
 * Audio is first extracted to 16 kHz mono with ffmpeg; heavy work runs under `nice` and is
 * bounded by RENDER_PROCESS_TIMEOUT_MS.
 */
export async function transcribeMedia(filePath: string, options: TranscribeOptions = {}): Promise<Transcript> {
  const config = options.config ?? (await loadConfig());
  const language = normalizeLanguage(options.language || config.language);
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "mokusocial-transcribe-"));
  try {
    const local = config.provider !== "openai-compatible";
    const audioPath = path.join(workDir, local ? "audio.wav" : "audio.flac");
    await extractAudio(filePath, audioPath, local ? "wav" : "flac", { signal: options.signal, timeoutMs: options.timeoutMs });

    let parsed;
    let model: string;
    let durationSeconds: number | undefined;
    if (local) {
      durationSeconds = wavDurationSeconds((await fs.stat(audioPath)).size);
      const result = await transcribeWithWhisperLocal(audioPath, workDir, {
        localModel: config.localModel,
        language,
        signal: options.signal,
        timeoutMs: options.timeoutMs,
      });
      parsed = result;
      model = result.model;
    } else {
      parsed = await transcribeWithOpenAiCompatible(audioPath, {
        apiBaseUrl: config.apiBaseUrl,
        apiKey: config.apiKey,
        model: config.model,
        language,
        signal: options.signal,
        timeoutMs: options.timeoutMs,
      });
      model = config.model;
      durationSeconds = parsed.durationSeconds;
    }

    return {
      kind: "speech",
      language: parsed.language ?? language,
      durationSeconds: durationSeconds ?? parsed.durationSeconds,
      lines: finalizeTranscriptLines(parsed.lines, options.chunk),
      provider: local ? "whisper-local" : "openai-compatible",
      model,
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
