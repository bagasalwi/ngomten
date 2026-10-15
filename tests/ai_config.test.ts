import { expect, test } from "bun:test";
import { normalizeAiConfig, toPublicAiConfig } from "../packages/database/src/ai-config";
import type { StoredAiConfig } from "../packages/database/src/settings";

const base: StoredAiConfig = {
  provider: "minimax",
  apiBaseUrl: "https://ai.sumopod.com/v1/",
  apiKey: "secret",
  model: "Qwen3-32B",
  temperature: 0,
  maxTokens: 500,
};

test("normalizes legacy MiniMax labels to the Sumopod provider", () => {
  const result = normalizeAiConfig(base);
  expect(result.provider).toBe("sumopod");
  expect(result.apiBaseUrl).toBe("https://ai.sumopod.com/v1");
  expect(result.model).toBe("Qwen3-32B");
  expect(result.temperature).toBe(0);
});

test("preserves custom endpoints and redacts API keys", () => {
  const result = normalizeAiConfig({ ...base, provider: "custom", apiBaseUrl: "https://example.test/v1/" });
  expect(result.provider).toBe("custom");
  expect(result.apiBaseUrl).toBe("https://example.test/v1");
  const publicConfig = toPublicAiConfig(result);
  expect(publicConfig.hasApiKey).toBe(true);
  expect("apiKey" in publicConfig).toBe(false);
});

test("public config hides the Tavily key", () => {
  const publicConfig = toPublicAiConfig(normalizeAiConfig({ ...base, searchApiKey: "tvly-secret" }));
  expect(publicConfig.hasSearchApiKey).toBe(true);
  expect("searchApiKey" in publicConfig).toBe(false);
  expect(JSON.stringify(publicConfig)).not.toContain("tvly-secret");
});
