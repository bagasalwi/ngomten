import { db } from "./client";
import { appSettings } from "./schema";
import { eq } from "drizzle-orm";
import { normalizeAiConfig, validateAiConfig } from "./ai-config";

export interface StoredAiConfig {
  provider: string; // "sumopod" | "openai" | "groq" | "anthropic" (Messages API) | "custom"
  apiBaseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
  maxTokens: number;
  /**
   * Legacy: the caption prompt before migration 0017 copied it into the first workspace's caption
   * profile. Generation ignores it; it is kept in app_settings only so a rollback still finds it.
   */
  systemPrompt?: string;
  /** Google Search grounding for Gemini models (via Sumopod). Defaults to on. */
  webSearch?: boolean;
  /** Tavily API key for web search. Empty: search through the AI proxy's `/v1/search` (OmniRoute). */
  searchApiKey?: string;
  /** "Model cadangan": tried once when the main model is busy (429/503/529). Empty: none. */
  fallbackModel?: string;
}

export const DEFAULT_AI_CONFIG: StoredAiConfig = {
  provider: "sumopod",
  apiBaseUrl: "https://ai.sumopod.com/v1",
  apiKey: "",
  model: "MiniMax-M2.7-highspeed",
  temperature: 0.7,
  maxTokens: 4096,
  webSearch: true,
};

export async function getAiConfig(): Promise<StoredAiConfig> {
  try {
    const [row] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, "ai_config"))
      .limit(1);

    if (row && row.value) {
      const val = row.value as any;
      return normalizeAiConfig({
        provider: val.provider || DEFAULT_AI_CONFIG.provider,
        apiBaseUrl: val.apiBaseUrl || process.env.AI_API_BASE || DEFAULT_AI_CONFIG.apiBaseUrl,
        apiKey: val.apiKey || process.env.AI_API_KEY || DEFAULT_AI_CONFIG.apiKey,
        model: val.model || process.env.AI_MODEL || DEFAULT_AI_CONFIG.model,
        temperature: typeof val.temperature === "number" ? val.temperature : DEFAULT_AI_CONFIG.temperature,
        maxTokens: typeof val.maxTokens === "number" ? val.maxTokens : DEFAULT_AI_CONFIG.maxTokens,
        systemPrompt: val.systemPrompt || undefined,
        webSearch: typeof val.webSearch === "boolean" ? val.webSearch : DEFAULT_AI_CONFIG.webSearch,
        searchApiKey: typeof val.searchApiKey === "string" && val.searchApiKey ? val.searchApiKey : undefined,
        fallbackModel: typeof val.fallbackModel === "string" && val.fallbackModel.trim() ? val.fallbackModel.trim() : undefined,
      });
    }
  } catch (err) {
    console.warn("[getAiConfig] Failed to query app_settings, falling back:", err);
  }

  return normalizeAiConfig({
    provider: "sumopod",
    apiBaseUrl: process.env.AI_API_BASE || DEFAULT_AI_CONFIG.apiBaseUrl,
    apiKey: process.env.AI_API_KEY || DEFAULT_AI_CONFIG.apiKey,
    model: process.env.AI_MODEL || DEFAULT_AI_CONFIG.model,
    temperature: DEFAULT_AI_CONFIG.temperature,
    maxTokens: DEFAULT_AI_CONFIG.maxTokens,
    webSearch: DEFAULT_AI_CONFIG.webSearch,
  });
}

export async function saveAiConfig(config: Partial<StoredAiConfig>): Promise<StoredAiConfig> {
  const current = await getAiConfig();
  const updated: StoredAiConfig = {
    ...current,
    ...config,
    temperature: typeof config.temperature === "number" ? config.temperature : current.temperature,
    maxTokens: typeof config.maxTokens === "number" ? config.maxTokens : current.maxTokens,
  };

  const validationError = validateAiConfig(updated);
  if (validationError) throw new Error(validationError);

  const [existing] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, "ai_config"))
    .limit(1);

  if (existing) {
    await db
      .update(appSettings)
      .set({
        value: updated,
        description: "AI Model & Generation Configuration",
        updatedAt: new Date(),
      })
      .where(eq(appSettings.key, "ai_config"));
  } else {
    await db.insert(appSettings).values({
      key: "ai_config",
      value: updated,
      description: "AI Model & Generation Configuration",
      updatedAt: new Date(),
    });
  }

  return updated;
}
