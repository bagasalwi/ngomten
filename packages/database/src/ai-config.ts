import type { StoredAiConfig } from "./settings";
import { aiReady } from "@ngomten/shared/src/ai-chat";

export function normalizeAiConfig(config: StoredAiConfig): StoredAiConfig {
  const apiBaseUrl = config.apiBaseUrl.trim().replace(/\/+$/, "");
  let provider = config.provider;
  try {
    const hostname = new URL(apiBaseUrl).hostname;
    if (provider === "minimax") provider = hostname === "ai.sumopod.com" ? "sumopod" : "custom";
  } catch {
    // Validation is performed by the settings endpoint; preserve the value here for safe reads.
  }
  return { ...config, provider, apiBaseUrl };
}

export function toPublicAiConfig(config: StoredAiConfig) {
  // systemPrompt is a legacy key (ignored since 0017, when caption profiles took over the prompt).
  const { apiKey, searchApiKey, systemPrompt: _legacyPrompt, ...publicConfig } = config;
  // ready: a key, or a server on this machine/network that needs none ("AI belum diatur" otherwise).
  return { ...publicConfig, hasApiKey: Boolean(apiKey), hasSearchApiKey: Boolean(searchApiKey), ready: aiReady(apiKey, config.apiBaseUrl) };
}

export function validateAiConfig(config: Partial<StoredAiConfig>): string | null {
  if (config.provider !== undefined && !["sumopod", "openai", "groq", "anthropic", "custom"].includes(config.provider)) {
    return "Provider AI tidak dikenal.";
  }
  if (config.apiBaseUrl !== undefined) {
    try {
      const url = new URL(config.apiBaseUrl);
      if (!["http:", "https:"].includes(url.protocol)) return "API Base URL harus menggunakan HTTP atau HTTPS.";
    } catch {
      return "API Base URL tidak valid.";
    }
  }
  if (config.model !== undefined && !config.model.trim()) return "Model AI wajib diisi.";
  if (config.fallbackModel !== undefined && config.fallbackModel.length > 200) return "Nama model cadangan terlalu panjang.";
  if (config.temperature !== undefined && (!Number.isFinite(config.temperature) || config.temperature < 0 || config.temperature > 2)) {
    return "Temperature harus berada di antara 0 dan 2.";
  }
  if (config.maxTokens !== undefined && (!Number.isInteger(config.maxTokens) || config.maxTokens < 1 || config.maxTokens > 100000)) {
    return "Max tokens harus berupa bilangan bulat positif maksimal 100000.";
  }
  return null;
}
