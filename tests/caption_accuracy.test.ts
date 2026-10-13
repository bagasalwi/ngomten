import { describe, expect, it, afterEach } from "bun:test";
import { captionEngine } from "../packages/caption-engine/src";
import { MOKULTUR_CAPTION, MOKULTUR_DISCLAIMER } from "./helpers/mokultur-caption";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

export const MODEL_OUTPUT = [
  "## Perfect Blue dan Cermin yang Retak",
  "Ada film yang terasa makin relevan seiring waktu.",
  "Mima meninggalkan dunia idol dan identitasnya mulai kabur di antara layar dan kenyataan.",
  "Anime/Film: Perfect Blue\nStudio: Madhouse\nGenre/Status: Psychological Thriller / Classic Film\nRelease: 1997-02-28",
  "Menurutmu, siapa sebenarnya yang mengendalikan Mima?",
  "© 1997 Satoshi Kon / Madhouse / Rex Entertainment",
  "This content is for informational and entertainment purposes only.",
  "#perfectblue #satoshikon #anime #mokultur #psychological",
].join("\n\n");
/** The headline becomes the content title; the copy-paste caption starts at the hook. */
export const RENDERED = MODEL_OUTPUT.split("\n\n").slice(1).join("\n\n");

function mockAI(content: string, capture?: (body: any) => void) {
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.endsWith("/chat/completions")) throw new Error(`Unexpected fetch: ${url}`);
    capture?.(JSON.parse(String(init?.body ?? "{}")));
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
  }) as typeof fetch;
}
const AI = { apiBase: "https://ai.test/v1", apiKey: "test-key", model: "m" };

describe("format preservation", () => {
  // Note: the KB auto-detects "Perfect Blue" from the free-form context and now contributes
  // a second verified copyright line that the model output didn't write. That's the intended
  // grounding behaviour (verified facts win over the model), not a format regression: the
  // rendered *shape* (headline/hook/body/metadata block/engagement/copyright/disclaimer/hashtags
  // joined with blank lines) is identical to the pre-change layout.
  it("keeps the model's own copyright when it already matches the only verified line", async () => {
    const singleCopyrightOutput = MODEL_OUTPUT; // model wrote exactly the KB's first copyright line
    mockAI(singleCopyrightOutput);
    const res = await captionEngine.generate({ ...MOKULTUR_CAPTION,
      context: "Perfect Blue karya Satoshi Kon", useAI: true, aiConfig: AI,
    });
    // Verified facts (KB has 2 copyright lines for Perfect Blue) take priority deterministically,
    // so the rendered copyright block now includes both verified lines.
    expect(res.headline).toBe("Perfect Blue dan Cermin yang Retak");
    expect(res.renderedCaption).toBe([
      "Ada film yang terasa makin relevan seiring waktu.",
      "Mima meninggalkan dunia idol dan identitasnya mulai kabur di antara layar dan kenyataan.",
      "Anime/Film: Perfect Blue\nStudio: Madhouse\nGenre/Status: Psychological Thriller / Classic Film\nRelease: 1997-02-28",
      "Menurutmu, siapa sebenarnya yang mengendalikan Mima?",
      "© 1997 Satoshi Kon / Madhouse / Rex Entertainment\n© Yoshikazu Takeuchi / Tokuma Shoten",
      "This content is for informational and entertainment purposes only.",
      "#perfectblue #satoshikon #anime #mokultur #psychological",
    ].join("\n\n"));
  });

  it("renders the exact Mokultur layout when verifiedFacts are supplied explicitly and match the model output", async () => {
    mockAI(MODEL_OUTPUT);
    const res = await captionEngine.generate({ ...MOKULTUR_CAPTION,
      context: "Perfect Blue karya Satoshi Kon", useAI: true, aiConfig: AI,
      verifiedFacts: {
        entityType: "film",
        title: { value: "Perfect Blue", source: "manual", confidence: 1 },
        studio: { value: "Madhouse", source: "manual", confidence: 1 },
        genreStatus: { value: "Psychological Thriller / Classic Film", source: "manual", confidence: 1 },
        release: { value: "1997-02-28", source: "manual", confidence: 1 },
        copyright: [{ value: "© 1997 Satoshi Kon / Madhouse / Rex Entertainment", source: "manual", confidence: 1 }],
      },
    });
    expect(res.renderedCaption).toBe(RENDERED);
  });

  it("sends verified facts in the user prompt, not only system prompt", async () => {
    let body: any;
    mockAI(MODEL_OUTPUT, (b) => (body = b));
    await captionEngine.generate({ ...MOKULTUR_CAPTION,
      context: "Perfect Blue", useAI: true,
      // The workspace caption profile's prompt is what the AI gets (not a global setting).
      profile: { ...MOKULTUR_CAPTION.profile, systemPrompt: "CUSTOM PROMPT FROM THE PROFILE" },
      aiConfig: { ...AI, systemPrompt: "IGNORED GLOBAL PROMPT" } as any,
      verifiedFacts: { entityType: "film", studio: { value: "Madhouse", source: "manual", confidence: 1 } },
    });
    const user = body.messages.find((m: any) => m.role === "user").content;
    expect(body.messages[0].content).toBe("CUSTOM PROMPT FROM THE PROFILE");
    expect(user).toContain("VERIFIED FACTS");
    expect(user).toContain("Studio: Madhouse");
  });
});
