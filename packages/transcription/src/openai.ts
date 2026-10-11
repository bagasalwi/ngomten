import fs from "node:fs/promises";
import path from "node:path";
import { parseOpenAiVerboseJson, type ParsedTranscript } from "./parse";
import { processTimeoutMs } from "./process";

export interface OpenAiTranscriptionRequest {
  apiBaseUrl: string;
  apiKey: string;
  model: string;
  language?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** Build the multipart body for `POST {base}/audio/transcriptions` (OpenAI / Groq compatible). */
export function buildTranscriptionForm(audio: Blob, filename: string, model: string, language?: string): FormData {
  const form = new FormData();
  form.append("file", audio, filename);
  form.append("model", model);
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  form.append("timestamp_granularities[]", "segment");
  form.append("temperature", "0");
  if (language) form.append("language", language);
  return form;
}

export async function transcribeWithOpenAiCompatible(audioPath: string, request: OpenAiTranscriptionRequest): Promise<ParsedTranscript> {
  const bytes = await fs.readFile(audioPath);
  if (bytes.length > 24 * 1024 * 1024) throw new Error("Audio terlalu besar untuk API transkripsi (maks. 24 MB). Potong videonya terlebih dahulu.");
  const filename = path.basename(audioPath);
  const mime = filename.endsWith(".flac") ? "audio/flac" : filename.endsWith(".wav") ? "audio/wav" : "application/octet-stream";
  const form = buildTranscriptionForm(new Blob([bytes], { type: mime }), filename, request.model, request.language);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new Error("timeout")), Math.min(request.timeoutMs ?? processTimeoutMs(), 10 * 60_000));
  const forwardAbort = () => controller.abort(request.signal?.reason);
  request.signal?.addEventListener("abort", forwardAbort, { once: true });
  try {
    const res = await (request.fetchImpl ?? fetch)(`${request.apiBaseUrl.replace(/\/+$/, "")}/audio/transcriptions`, {
      method: "POST",
      headers: request.apiKey ? { Authorization: `Bearer ${request.apiKey}` } : {},
      body: form,
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      let message = `HTTP ${res.status}`;
      try {
        const parsed = JSON.parse(text);
        message = parsed.error?.message || parsed.message || message;
      } catch {
        if (text) message += `: ${text.slice(0, 160)}`;
      }
      throw new Error(`API transkripsi menolak permintaan: ${message}`);
    }
    try {
      return parseOpenAiVerboseJson(JSON.parse(text));
    } catch {
      throw new Error("Respons API transkripsi bukan JSON verbose_json yang valid.");
    }
  } catch (error: any) {
    if (controller.signal.aborted && !request.signal?.aborted) throw new Error("API transkripsi tidak merespons sebelum batas waktu.");
    throw error;
  } finally {
    clearTimeout(timeout);
    request.signal?.removeEventListener("abort", forwardAbort);
  }
}
