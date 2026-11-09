import { spawnTool, toolPath } from "@mokusocial/shared/src/platform";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { getStorageProvider, LocalStorageProvider, StoragePath, type StorageProvider } from "@mokusocial/storage";

/**
 * The audio peaks of a source video for the editor's timeline (gelombang suara, 9 Nov 2026):
 * one value per WAVEFORM_STEP seconds (the loudest sample in that slice, 0–1), computed once
 * with ffmpeg and cached next to the content's thumbnails. A video without sound answers an
 * empty list (the timeline then draws no wave).
 */
export const WAVEFORM_STEP = 0.05;
const SAMPLE_RATE = 4000;
export interface Waveform { version: 1; step: number; duration: number; peaks: number[] }

/** ffmpeg args: mono 16-bit PCM at SAMPLE_RATE on stdout, nothing else. */
export function waveformArgs(input: string): string[] {
  return ["-hide_banner", "-loglevel", "error", "-threads", "1", "-i", input, "-vn", "-sn", "-dn", "-ac", "1", "-ar", String(SAMPLE_RATE), "-f", "s16le", "-acodec", "pcm_s16le", "pipe:1"];
}

/** Peaks from little-endian 16-bit mono samples: the loudest |sample| per step, rounded to two decimals. */
export function peaksFromPcm(pcm: Buffer | Uint8Array, sampleRate = SAMPLE_RATE, step = WAVEFORM_STEP): Waveform {
  const bytes = pcm instanceof Buffer ? pcm : Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const samples = Math.floor(bytes.length / 2);
  const perStep = Math.max(1, Math.round(sampleRate * step));
  const peaks: number[] = [];
  for (let from = 0; from < samples; from += perStep) {
    let loudest = 0;
    const to = Math.min(samples, from + perStep);
    for (let i = from; i < to; i++) {
      const value = Math.abs(bytes.readInt16LE(i * 2));
      if (value > loudest) loudest = value;
    }
    peaks.push(Math.round((loudest / 32768) * 100) / 100);
  }
  return { version: 1, step, duration: Math.round((samples / sampleRate) * 100) / 100, peaks };
}

function run(args: string[], timeoutMs = 60_000): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawnTool(toolPath("ffmpeg"), args, { stdio: ["ignore", "pipe", "pipe"] });
    const chunks: Buffer[] = [];
    let stderr = "";
    const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error("ffmpeg timed out")); }, timeoutMs);
    child.stdout!.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.stderr!.on("data", (chunk) => { stderr = (stderr + chunk).slice(-1000); });
    child.on("error", (error) => { clearTimeout(timer); reject(error); });
    child.on("close", (code) => {
      clearTimeout(timer);
      // No audio stream: ffmpeg exits non-zero with "does not contain any stream"; that is an empty wave, not a failure.
      if (code === 0 || /does not contain any stream|Output file is empty|No audio/i.test(stderr)) resolve(Buffer.concat(chunks));
      else reject(new Error(`ffmpeg exited ${code}: ${stderr.trim()}`));
    });
  });
}

// At most two waveform processes at once, and one per asset.
let active = 0;
const waiting: Array<() => void> = [];
async function limited<T>(task: () => Promise<T>): Promise<T> {
  if (active >= 2) await new Promise<void>((resolve) => waiting.push(resolve));
  active++;
  try { return await task(); } finally { active--; waiting.shift()?.(); }
}
const inflight = new Map<string, Promise<Waveform>>();

/** The cached waveform of a video asset, computed on first request. */
export async function getWaveform(asset: { id: string; contentId: string; storageKey: string }, storage: StorageProvider = getStorageProvider()): Promise<Waveform> {
  const key = StoragePath.waveform(asset.contentId, asset.id);
  if (await storage.exists(key)) {
    try { return JSON.parse((await storage.get(key)).toString("utf8")) as Waveform; } catch { /* rebuilt below */ }
  }
  const pending = inflight.get(key);
  if (pending) return pending;
  const job = limited(async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mokusocial-wave-"));
    try {
      let input: string;
      if (storage instanceof LocalStorageProvider) input = storage.getAbsoluteFilePath(asset.storageKey);
      else {
        input = path.join(dir, path.basename(asset.storageKey) || "source");
        await pipeline((await storage.getStream(asset.storageKey)).body as any, createWriteStream(input));
      }
      const waveform = peaksFromPcm(await run(waveformArgs(input)));
      await storage.put(key, JSON.stringify(waveform), "application/json");
      return waveform;
    } finally {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }).finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}
