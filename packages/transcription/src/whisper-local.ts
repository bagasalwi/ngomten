import fs from "node:fs/promises";
import path from "node:path";
import { appDataDir, exeName, isWindows } from "@mokusocial/shared/src/platform";
import { parseWhisperCppJson, type ParsedTranscript } from "./parse";
import { runBoundedProcess } from "./process";

/**
 * Where whisper.cpp and its models live: ~/.local/share/mokusocial on the server
 * (scripts/setup-whisper.sh builds it there), %LOCALAPPDATA%\Mokusocial on Windows, where the
 * desktop app unpacks its Vulkan build to tools\whisper.
 */
export const WHISPER_DATA_DIR = appDataDir();
export const DEFAULT_WHISPER_BIN = isWindows
  ? path.join(WHISPER_DATA_DIR, "tools", "whisper", exeName("whisper-cli"))
  : path.join(WHISPER_DATA_DIR, "whisper.cpp/build/bin/whisper-cli");
export const DEFAULT_WHISPER_MODELS_DIR = path.join(WHISPER_DATA_DIR, "models");
/** Preference when no model is configured: small is the measured accuracy/speed sweet spot on 2 vCPU. */
const AUTO_MODELS = ["small", "base"];

export interface WhisperLocalSetup {
  bin: string;
  modelPath: string;
  model: string;
  threads: number;
}

async function exists(file: string): Promise<boolean> {
  return fs.access(file).then(() => true, () => false);
}

export function whisperModelsDir(env: Record<string, string | undefined> = process.env): string {
  return env.WHISPER_MODEL_PATH ? path.dirname(env.WHISPER_MODEL_PATH) : DEFAULT_WHISPER_MODELS_DIR;
}

/** Model names ("small", "base" …) with a ggml file in the models directory. */
export async function listLocalWhisperModels(env: Record<string, string | undefined> = process.env): Promise<string[]> {
  const dirs = [...new Set([whisperModelsDir(env), DEFAULT_WHISPER_MODELS_DIR])];
  const names = new Set<string>();
  for (const dir of dirs) {
    for (const file of await fs.readdir(dir).catch(() => [] as string[])) {
      const match = /^ggml-([A-Za-z0-9._-]+)\.bin$/.exec(file);
      if (match && !match[1].startsWith("silero")) names.add(match[1]);
    }
  }
  return [...names].sort();
}

/**
 * Resolve binary, model and threads. Precedence: settings `localModel` (a name inside the models
 * directory) → WHISPER_MODEL_PATH → ggml-small.bin → ggml-base.bin.
 */
export async function resolveWhisperLocal(localModel: string, env: Record<string, string | undefined> = process.env): Promise<WhisperLocalSetup> {
  const bin = env.WHISPER_CPP_BIN || DEFAULT_WHISPER_BIN;
  if (!(await exists(bin))) {
    throw new Error(`whisper.cpp belum terpasang (${bin} tidak ditemukan). ${isWindows ? "Pasang lewat Mokusocial Desktop → Diagnostik" : "Jalankan scripts/setup-whisper.sh"} atau set WHISPER_CPP_BIN.`);
  }
  const requestedThreads = Number(env.WHISPER_THREADS ?? 2);
  const threads = Number.isInteger(requestedThreads) && requestedThreads >= 1 ? Math.min(requestedThreads, 16) : 2;
  const candidates: string[] = [];
  if (localModel) {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(localModel) || localModel.includes("..")) throw new Error("Nama model lokal tidak valid.");
    candidates.push(path.join(whisperModelsDir(env), `ggml-${localModel}.bin`), path.join(DEFAULT_WHISPER_MODELS_DIR, `ggml-${localModel}.bin`));
  } else {
    if (env.WHISPER_MODEL_PATH) candidates.push(env.WHISPER_MODEL_PATH);
    for (const name of AUTO_MODELS) candidates.push(path.join(whisperModelsDir(env), `ggml-${name}.bin`));
  }
  for (const modelPath of candidates) {
    if (await exists(modelPath)) {
      const model = /ggml-(.+)\.bin$/.exec(path.basename(modelPath))?.[1] ?? path.basename(modelPath);
      return { bin, modelPath, model, threads };
    }
  }
  throw new Error(`Model whisper tidak ditemukan (${candidates[0]}). Unduh model ggml ke ${whisperModelsDir(env)} atau set WHISPER_MODEL_PATH.`);
}

/** Arguments for whisper-cli: full JSON with token timings, non-speech tokens suppressed. */
export function whisperCliArgs(setup: WhisperLocalSetup, wavPath: string, outputBase: string, language?: string): string[] {
  return [
    "-m", setup.modelPath,
    "-t", String(setup.threads),
    "-l", language || "auto",
    "-ojf", "-sns", "-np",
    "-of", outputBase,
    "-f", wavPath,
  ];
}

export async function transcribeWithWhisperLocal(
  wavPath: string,
  workDir: string,
  opts: { localModel: string; language?: string; signal?: AbortSignal; timeoutMs?: number },
): Promise<ParsedTranscript & { model: string }> {
  const setup = await resolveWhisperLocal(opts.localModel);
  const outputBase = path.join(workDir, "whisper");
  await runBoundedProcess(setup.bin, whisperCliArgs(setup, wavPath, outputBase, opts.language), {
    niceness: 10,
    signal: opts.signal,
    timeoutMs: opts.timeoutMs,
  });
  const parsed = parseWhisperCppJson(await fs.readFile(`${outputBase}.json`));
  return { ...parsed, model: setup.model };
}
