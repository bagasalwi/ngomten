import { postChatCompletion } from "@ngomten/shared/src/ai-chat";
import { aiReady } from "@ngomten/shared/src/ai-chat";
/**
 * Minimal chat call (OpenAI-compatible or Anthropic, through postChatCompletion) with the same settings the caption engine uses
 * (`getAiConfig()` → apiBaseUrl, apiKey, model). Returns null on any failure so callers fall back.
 */
export interface LyricsAiConfig {
  /** "anthropic" for the Messages API; the rest are OpenAI-compatible. */
  provider?: string;
  apiBase: string;
  apiKey: string;
  model: string;
  maxTokens?: number;
  /** Tried once when `model` is busy (see postChatCompletion). */
  fallbackModel?: string;
  /** Tavily/Serper search through the AI proxy (`searchWebForCaption`), when enabled. */
  webSearch?: boolean;
  /** Tavily key for direct search (see `searchWebForCaption`). */
  searchApiKey?: string;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export async function chatJson(
  config: LyricsAiConfig | null | undefined,
  messages: { role: "system" | "user"; content: string }[],
  options: { fetch?: FetchLike; timeoutMs?: number; maxTokens?: number } = {},
): Promise<string | null> {
  if (!config || !aiReady(config.apiKey, config.apiBase) || !config.apiBase || !config.model) return null;
  const fetchImpl = options.fetch ?? (globalThis.fetch as FetchLike);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 60000);
  try {
    const { response: res } = await postChatCompletion({
      provider: config.provider, apiBase: config.apiBase, apiKey: config.apiKey, model: config.model, fallbackModel: config.fallbackModel,
      fetchImpl, signal: controller.signal,
      body: {
        messages,
        temperature: 0,
        // Thinking models spend part of the budget on reasoning; keep room for the answer.
        max_tokens: Math.max(options.maxTokens ?? 4096, config.maxTokens ?? 0),
      },
    });
    if (!res.ok) {
      console.warn(`[lyrics] AI provider response ${res.status}`);
      return null;
    }
    const data = (await res.json()) as any;
    const content = data?.choices?.[0]?.message?.content;
    return typeof content === "string" ? content.replace(/<think>[\s\S]*?<\/think>/gi, "").trim() : null;
  } catch (error) {
    console.warn("[lyrics] AI request failed:", error instanceof Error ? error.message : error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** First balanced JSON object/array in a model reply (handles ```json fences and chatter). */
export function extractJson(raw: string, kind: "object" | "array"): unknown {
  const text = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/```(?:json)?/gi, "");
  const open = kind === "object" ? "{" : "[", close = kind === "object" ? "}" : "]";
  for (let start = text.indexOf(open); start !== -1; start = text.indexOf(open, start + 1)) {
    let depth = 0, inString = false, escaped = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === open) depth++;
      else if (ch === close && --depth === 0) {
        try { return JSON.parse(text.slice(start, i + 1)); } catch { break; }
      }
    }
  }
  return undefined;
}
