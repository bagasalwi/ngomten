import { expect, test } from "bun:test";
import { captionEngine } from "../packages/caption-engine/src";
import { MOKULTUR_CAPTION, MOKULTUR_DISCLAIMER } from "./helpers/mokultur-caption";

test("AI generation uses the configured provider endpoint and model", async () => {
  const originalFetch = globalThis.fetch;
  let request: Request | undefined;
  globalThis.fetch = async (input, init) => {
    request = new Request(input, init);
    return new Response(JSON.stringify({
      choices: [{ message: { content: "## Kabar Kultur\n\nAnime/Film: Test\nStudio: Studio\nGenre/Status: Kultur\nRelease: 2026\n\nCerita singkat.\n\n#anime #film" } }],
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const result = await captionEngine.generate({ ...MOKULTUR_CAPTION,
      context: "Konteks test",
      useAI: true,
      aiConfig: {
        apiBase: "https://ai.sumopod.com/v1/",
        apiKey: "test-key",
        model: "Qwen3-32B",
        temperature: 0,
        maxTokens: 300,
      },
    });
    expect(request?.url).toBe("https://ai.sumopod.com/v1/chat/completions");
    expect(JSON.parse(await request!.text()).model).toBe("Qwen3-32B");
    expect(request?.headers.get("authorization")).toBe("Bearer test-key");
    expect(result.disclaimer).toBe("This content is for informational and entertainment purposes only.");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
