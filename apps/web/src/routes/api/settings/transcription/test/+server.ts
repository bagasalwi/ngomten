import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getTranscriptionConfig, mergeTranscriptionConfig, originOf, validateTranscriptionConfig } from "@mokusocial/database";
import { runBoundedProcess, transcribeMedia } from "@mokusocial/transcription";
import { transcriptionUpdateFromBody } from "$lib/server/transcription";
import { adminGuard } from "$lib/server/auth";
import { toolPath } from "@mokusocial/shared/src/platform";

/**
 * Runs the configured engine (or unsaved form values) on a short generated clip, proving the
 * binary/model or the API endpoint, key and model work end to end.
 */
export const POST: RequestHandler = async ({ request, locals }) => {
  const denied = await adminGuard(locals);
  if (denied) return denied;
  const current = await getTranscriptionConfig();
  const body = await request.json().catch(() => ({}));
  const update = transcriptionUpdateFromBody(body);
  const config = mergeTranscriptionConfig(current, update);
  const validationError = validateTranscriptionConfig(config);
  if (validationError) return json({ success: false, error: validationError }, { status: 400 });
  if (config.provider === "openai-compatible" && !config.apiKey && originOf(config.apiBaseUrl) !== originOf(current.apiBaseUrl)) {
    return json({ success: false, error: "Masukkan API key untuk endpoint baru sebelum menguji." }, { status: 400 });
  }

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mokusocial-transcribe-test-"));
  const started = Date.now();
  try {
    const sample = path.join(dir, "sample.wav");
    await runBoundedProcess(toolPath("ffmpeg"), [
      "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-ac", "1", "-ar", "16000", sample,
    ], { timeoutMs: 20_000 });
    const transcript = await transcribeMedia(sample, { config, timeoutMs: 120_000, signal: request.signal });
    const latencyMs = Date.now() - started;
    return json({
      success: true,
      latencyMs,
      provider: transcript.provider,
      model: transcript.model,
      message: `Transkripsi berjalan (${transcript.provider === "whisper-local" ? "whisper.cpp lokal" : "API"} · model ${transcript.model}) dalam ${(latencyMs / 1000).toFixed(1)} detik.`,
    });
  } catch (err: any) {
    return json({ success: false, latencyMs: Date.now() - started, error: err?.message || "Tes transkripsi gagal." });
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
};
