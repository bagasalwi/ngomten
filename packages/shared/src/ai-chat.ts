import { wellFormedJson } from "./well-formed";

/**
 * One chat completion for every AI call in the app (captions, the best-of-three pick, rewrites,
 * lyrics, the settings test). Two wire formats:
 * - OpenAI-compatible `/chat/completions` (Sumopod, OpenAI, Groq, kiro.rs, local servers);
 * - Anthropic's Messages API (`provider: "anthropic"`, `/messages`): the OpenAI-shaped body is
 *   translated on the way out and the answer back into `choices[0].message.content`, so callers
 *   read one shape.
 * When the model is busy (429 Too Many Requests, 503, 529: Kiro's "INSUFFICIENT_MODEL_CAPACITY"
 * arrives as 429, Anthropic's "overloaded" as 529) and a fallback model is set, the request is sent
 * once more with that model. `busy` says whether the last answer was such a refusal, so callers can
 * tell the person the AI service is full rather than that it did not answer.
 */
export const AI_BUSY_STATUSES: ReadonlySet<number> = new Set([429, 503, 529]);

export const ANTHROPIC_API_BASE = "https://api.anthropic.com/v1";
export const ANTHROPIC_VERSION = "2023-06-01";

export interface ChatCompletionRequest {
  /** "anthropic" sends the Messages API; anything else is OpenAI-compatible. */
  provider?: string;
  apiBase: string;
  apiKey: string;
  model: string;
  /** Another model on the same service, tried once when `model` is busy; empty or the same: none. */
  fallbackModel?: string;
  /** The OpenAI-shaped body without `model` (messages, temperature, max_tokens, tools…). */
  body: Record<string, unknown>;
  signal?: AbortSignal;
  fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
}

export interface ChatCompletionAnswer {
  /** An OpenAI-shaped answer when ok (`choices[0].message.content`), the provider's own error otherwise. */
  response: Response;
  /** The model that gave this answer. */
  model: string;
  /** The answer is a busy refusal (after the fallback, when there was one). */
  busy: boolean;
}

/**
 * Whether the AI settings can reach a model: an API key, or a server on this machine or the local
 * network (Ollama, vLLM, a proxy on 127.0.0.1) that needs none. False means "AI belum diatur".
 */
export function aiReady(apiKey: string | undefined, apiBase: string | undefined): boolean {
  if ((apiKey || "").trim()) return true;
  let host = "";
  try { host = new URL(apiBase || "").hostname.toLowerCase(); } catch { return false; }
  return host === "localhost" || host === "::1" || host === "[::1]" || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)
    || host.endsWith(".local") || host.endsWith(".internal") || (!!host && !host.includes("."));
}

/** What the person sees when nothing is set: where to fix it. */
export const AI_NOT_CONFIGURED_MESSAGE = "AI belum diatur. App Admin bisa mengisinya di Pengaturan → AI untuk caption.";

export function isAnthropicProvider(provider: string | undefined): boolean {
  return provider === "anthropic";
}

type ChatMessage = { role?: unknown; content?: unknown };

/** The OpenAI-shaped body as a Messages API body: system prompts lifted out, no `tools` (Gemini's search). */
export function toAnthropicMessagesBody(body: Record<string, unknown>, model: string): Record<string, unknown> {
  const messages = (Array.isArray(body.messages) ? body.messages : []) as ChatMessage[];
  const text = (content: unknown) => (typeof content === "string" ? content : Array.isArray(content) ? content.map((part: any) => part?.text ?? "").join("") : String(content ?? ""));
  const system = messages.filter((m) => m.role === "system").map((m) => text(m.content)).filter(Boolean).join("\n\n");
  const turns = messages.filter((m) => m.role === "user" || m.role === "assistant").map((m) => ({ role: m.role as string, content: text(m.content) }));
  const maxTokens = Number(body.max_tokens);
  // No temperature: the Claude 5 models refuse it ("`temperature` is deprecated for this model",
  // 400) and the older ones default to 1, which every caller here is fine with.
  return {
    model,
    // The Messages API requires max_tokens.
    max_tokens: Number.isFinite(maxTokens) && maxTokens > 0 ? Math.round(maxTokens) : 4096,
    ...(system ? { system } : {}),
    messages: turns.length ? turns : [{ role: "user", content: system || "Halo" }],
  };
}

/** A Messages API answer in the OpenAI shape the callers read. */
export function fromAnthropicMessage(data: any): Record<string, unknown> {
  const blocks: any[] = Array.isArray(data?.content) ? data.content : [];
  const content = blocks.filter((b) => b?.type === "text" && typeof b.text === "string").map((b) => b.text).join("");
  return {
    id: data?.id,
    model: data?.model,
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: data?.stop_reason === "max_tokens" ? "length" : "stop" }],
    usage: data?.usage ? { prompt_tokens: data.usage.input_tokens, completion_tokens: data.usage.output_tokens } : undefined,
  };
}

export async function postChatCompletion(request: ChatCompletionRequest): Promise<ChatCompletionAnswer> {
  const fetchImpl = request.fetchImpl ?? (globalThis.fetch as NonNullable<ChatCompletionRequest["fetchImpl"]>);
  const base = request.apiBase.replace(/\/+$/, "");
  const anthropic = isAnthropicProvider(request.provider);
  const send = async (model: string): Promise<Response> => {
    if (!anthropic) {
      return fetchImpl(`${base}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(request.apiKey ? { Authorization: `Bearer ${request.apiKey}` } : {}) },
        body: wellFormedJson({ ...request.body, model }),
        signal: request.signal,
      });
    }
    const res = await fetchImpl(`${base}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": request.apiKey, "anthropic-version": ANTHROPIC_VERSION },
      body: wellFormedJson(toAnthropicMessagesBody(request.body, model)),
      signal: request.signal,
    });
    if (!res.ok) return res;
    const data = await res.json();
    return new Response(JSON.stringify(fromAnthropicMessage(data)), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  let model = request.model;
  let response = await send(model);
  const fallback = request.fallbackModel?.trim();
  if (AI_BUSY_STATUSES.has(response.status) && fallback && fallback !== model) {
    console.warn(`[AI] ${model} is busy (${response.status}); trying ${fallback}.`);
    await response.body?.cancel().catch(() => undefined);
    model = fallback;
    response = await send(model);
  }
  return { response, model, busy: AI_BUSY_STATUSES.has(response.status) };
}
