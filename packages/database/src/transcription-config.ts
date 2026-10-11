/**
 * Audio transcription settings (app_settings key "transcription").
 * Pure helpers only: no database access, so they are safe to unit test and to import anywhere.
 */
export type TranscriptionProvider = "whisper-local" | "openai-compatible";

export interface StoredTranscriptionConfig {
  /** "whisper-local" runs whisper.cpp on this server; "openai-compatible" calls `{apiBaseUrl}/audio/transcriptions`. */
  provider: TranscriptionProvider;
  apiBaseUrl: string;
  /** Secret: never returned to the browser (see toPublicTranscriptionConfig). */
  apiKey: string;
  /** Remote model, e.g. "whisper-large-v3-turbo" (Groq) or "whisper-1" (OpenAI). */
  model: string;
  /**
   * Local ggml model name, e.g. "small" → `<models dir>/ggml-small.bin`. Empty = automatic
   * (WHISPER_MODEL_PATH, then ggml-small.bin, then ggml-base.bin). Binary and model paths are
   * deliberately env-only so the web UI can never point the server at an arbitrary executable.
   */
  localModel: string;
  /** Default spoken language ("id", "en", "ja" …); empty = auto-detect. */
  language: string;
}

export const TRANSCRIPTION_SETTINGS_KEY = "transcription";
export const TRANSCRIPTION_PROVIDERS: TranscriptionProvider[] = ["whisper-local", "openai-compatible"];

export const DEFAULT_TRANSCRIPTION_CONFIG: StoredTranscriptionConfig = {
  provider: "whisper-local",
  apiBaseUrl: "https://api.groq.com/openai/v1",
  apiKey: "",
  model: "whisper-large-v3-turbo",
  localModel: "",
  language: "",
};

const LOCAL_MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const LANGUAGE_PATTERN = /^[a-z]{2,3}$/;

export function normalizeTranscriptionConfig(input: Partial<StoredTranscriptionConfig> | null | undefined): StoredTranscriptionConfig {
  const value = input || {};
  const text = (field: unknown, fallback: string) => (typeof field === "string" ? field.trim() : fallback);
  const provider = TRANSCRIPTION_PROVIDERS.includes(value.provider as TranscriptionProvider)
    ? (value.provider as TranscriptionProvider)
    : DEFAULT_TRANSCRIPTION_CONFIG.provider;
  return {
    provider,
    apiBaseUrl: (text(value.apiBaseUrl, "") || DEFAULT_TRANSCRIPTION_CONFIG.apiBaseUrl).replace(/\/+$/, ""),
    apiKey: text(value.apiKey, ""),
    model: text(value.model, "") || DEFAULT_TRANSCRIPTION_CONFIG.model,
    localModel: text(value.localModel, ""),
    language: text(value.language, "").toLowerCase(),
  };
}

export function validateTranscriptionConfig(config: Partial<StoredTranscriptionConfig>): string | null {
  if (config.provider !== undefined && !TRANSCRIPTION_PROVIDERS.includes(config.provider)) return "Provider transkripsi tidak dikenal.";
  if (config.apiBaseUrl !== undefined) {
    try {
      const url = new URL(config.apiBaseUrl);
      if (!["http:", "https:"].includes(url.protocol)) return "API Base URL harus menggunakan HTTP atau HTTPS.";
    } catch {
      return "API Base URL tidak valid.";
    }
  }
  if (config.model !== undefined && config.provider === "openai-compatible" && !config.model.trim()) return "Model transkripsi wajib diisi.";
  if (config.model !== undefined && config.model.length > 128) return "Nama model terlalu panjang.";
  if (config.localModel !== undefined && config.localModel !== "" && (!LOCAL_MODEL_PATTERN.test(config.localModel) || config.localModel.includes(".."))) {
    return "Nama model lokal hanya boleh berisi huruf, angka, titik, garis bawah dan tanda hubung.";
  }
  if (config.language !== undefined && config.language !== "" && !LANGUAGE_PATTERN.test(config.language)) {
    return "Bahasa harus berupa kode 2–3 huruf (mis. id, en, ja) atau kosong untuk deteksi otomatis.";
  }
  return null;
}

/**
 * Merge a settings update. A blank key keeps the stored one, except when the endpoint origin
 * changes: then the old key is dropped so it is never sent to a host it was not entered for.
 */
export function mergeTranscriptionConfig(current: StoredTranscriptionConfig, update: Partial<StoredTranscriptionConfig>): StoredTranscriptionConfig {
  const next = normalizeTranscriptionConfig({ ...current, ...update, apiKey: update.apiKey?.trim() || current.apiKey });
  if (!update.apiKey?.trim() && originOf(next.apiBaseUrl) !== originOf(current.apiBaseUrl)) next.apiKey = "";
  return next;
}

export function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}

export function toPublicTranscriptionConfig(config: StoredTranscriptionConfig) {
  const { apiKey, ...publicConfig } = config;
  return { ...publicConfig, hasApiKey: Boolean(apiKey) };
}
