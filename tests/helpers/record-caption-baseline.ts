/**
 * Records tests/fixtures/mokultur_caption_prompt_baseline.json: the exact chat request the caption
 * engine sends for a Mokultur content (system prompt, user prompt, whole body), with the AI and
 * search calls mocked. Two cases: the global AI settings without a custom prompt (production
 * today: DEFAULT_MOKULTUR_SYSTEM_PROMPT) and with one (ai_config.systemPrompt wins).
 *   bun tests/helpers/record-caption-baseline.ts
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export const CAPTION_INPUT = {
  context: "Fall in Love, You False Angels diadaptasi menjadi anime oleh MAPPA dan tayang 2027.",
  sourceText: "Anime Fall in Love, You False Angels tayang 2027 oleh studio MAPPA.",
  fallbackTitle: "Fall in Love, You False Angels",
  useAI: true as const,
};
export const AI_CONFIG = { apiBase: "http://ai.invalid/v1", apiKey: "test-key", model: "gpt-test", temperature: 0.7, maxTokens: 4096, webSearch: false };
export const CUSTOM_GLOBAL_PROMPT = "CUSTOM PROMPT FROM SETTINGS\nBaris kedua.";

const COMPLETION = `## Judul\n\nHook pembuka yang cukup panjang.\n\nIsi paragraf analisis.\n\nAnime/Film: Fall in Love, You False Angels\nStudio: MAPPA\nGenre/Status: Romance / Upcoming\nRelease: 2027\n\nApa pendapatmu?\n\nThis content is for informational and entertainment purposes only.\n\n#a #b #c #d #e`;

/** Runs `generate` with fetch mocked; returns the chat request bodies it sent. */
export async function captureChatRequests(generate: () => Promise<unknown>): Promise<any[] & { result?: any }> {
  const original = globalThis.fetch;
  const bodies: any[] & { result?: any } = [];
  globalThis.fetch = (async (url: any, init?: any) => {
    const target = String(url);
    if (target.endsWith("/chat/completions")) {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ choices: [{ message: { content: COMPLETION } }] }), { status: 200, headers: { "content-type": "application/json" } });
    }
    // Jikan and web search: nothing found.
    return new Response(JSON.stringify({ data: [], results: [] }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    bodies.result = await generate();
  } finally {
    globalThis.fetch = original;
  }
  return bodies;
}

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
export const summarize = (body: any) => ({
  systemSha256: sha256(body.messages[0].content), systemLength: body.messages[0].content.length,
  userSha256: sha256(body.messages[1].content), bodySha256: sha256(JSON.stringify(body)),
});

if (import.meta.main) {
  const { captionEngine } = await import("../../packages/caption-engine/src");
  const defaultBodies = await captureChatRequests(() => captionEngine.generateDetailed({ ...CAPTION_INPUT, aiConfig: { ...AI_CONFIG } }));
  const customBodies = await captureChatRequests(() => captionEngine.generateDetailed({ ...CAPTION_INPUT, aiConfig: { ...AI_CONFIG, systemPrompt: CUSTOM_GLOBAL_PROMPT } }));
  const root = path.resolve(import.meta.dir, "../..");
  const fixture = {
    _comment: "Chat request for a Mokultur caption before caption profiles drove generation (recorded at 1b421a7 with tests/helpers/record-caption-baseline.ts).",
    defaultPrompt: { ...summarize(defaultBodies[0]), captionSha256: sha256(JSON.stringify(defaultBodies.result.caption)) },
    globalCustomPrompt: { ...summarize(customBodies[0]), captionSha256: sha256(JSON.stringify(customBodies.result.caption)) },
  };
  await fs.writeFile(path.join(root, "tests/fixtures/mokultur_caption_prompt_baseline.json"), JSON.stringify(fixture, null, 1) + "\n");
  if (process.argv[2]) await fs.writeFile(process.argv[2], JSON.stringify({ defaultBodies, customBodies }, null, 1));
  console.log(JSON.stringify(fixture, null, 1));
}
