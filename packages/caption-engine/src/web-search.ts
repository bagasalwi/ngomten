/**
 * Where a caption's web search goes for an AI config. The engine, the settings page and the
 * Caption panel read the same answer, so what the screens say is what a generation does.
 * - "off": "Riset dengan pencarian web" is switched off.
 * - "tavily": a Tavily key is stored; the search asks Tavily directly.
 * - "google": a Gemini model searches with Google Search inside the AI call (and the proxy's
 *   `/v1/search` is asked too when it has one).
 * - "proxy": the AI proxy's `/v1/search` (OmniRoute: Tavily, Serper, …); a proxy without that
 *   endpoint returns nothing and the caption is written without sources.
 * - "none": nowhere to ask. Anthropic has no search endpoint of its own, so without a Tavily key
 *   no search runs at all.
 */
export type WebSearchRoute = "off" | "tavily" | "google" | "proxy" | "none";

export function hostOfUrl(url: string): string {
  try { return new URL(url).hostname; } catch { return ""; }
}

/** api.anthropic.com (Messages API): chat only, no `/v1/search`. */
export function isAnthropicHost(apiBase: string): boolean {
  return /(^|\.)anthropic\.com$/i.test(hostOfUrl(apiBase));
}

/** True for providers that accept the Google Search tool through the chat-completions API. */
export function supportsWebSearch(model: string): boolean {
  return /gemini/i.test(model);
}

export function webSearchRoute(config: { webSearch?: boolean; apiBaseUrl?: string; model?: string; hasSearchApiKey?: boolean }): WebSearchRoute {
  if (config.webSearch === false) return "off";
  if (config.hasSearchApiKey) return "tavily";
  if (supportsWebSearch(config.model ?? "")) return "google";
  return isAnthropicHost(config.apiBaseUrl ?? "") ? "none" : "proxy";
}
