import { describe, expect, it, afterEach } from "bun:test";
import { captionEngine, parseWebGrounding, supportsWebSearch } from "../packages/caption-engine/src";
import { MOKULTUR_CAPTION, MOKULTUR_DISCLAIMER } from "./helpers/mokultur-caption";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const CONTEXT = "Check out the exclusive first look at The Guy She Was Interested In Wasn't a Guy At All coming to Crunchyroll in January 2027 MOKULTUR CAPTION";

const HOOK = "Masih ingat deg-degan waktu pertama kali sengaja mampir ke toko musik cuma buat nyari alasan ketemu seseorang yang punya selera lagu sama? Rasa penasaran manis bercampur canggung itu akhirnya beneran dapet wujud bergeraknya. Visual pertama The Guy She Was Interested In Wasn't a Guy At All resmi dirilis, membawa estetika hijau neon-hitam khas karya Sumiko Arai langsung ke layar kaca.";
const BODY = "Diadaptasi dari manga populer di X yang sempat memikat banyak orang lewat visual dua warnanya yang khas, ceritanya berfokus pada Aya Oosawa, siswi SMA gyaru yang jatuh hati pada sosok misterius penjaga toko CD bergaya rock androgini. Tanpa Aya sadari, sosok \"cowok keren\" berjaket longgar itu adalah Mitsuki Koga, teman sekelasnya yang pendiam dan selalu menutupi wajahnya di sekolah. Dinamika keduanya terbangun hangat lewat pertukaran musik indie-rock, rahasia identitas kecil yang bikin gemas, serta rasa nyaman yang pelan-pelan tumbuh tanpa perlu banyak kata.";
const METADATA = [
  "Anime/Film: The Guy She Was Interested In Wasn't a Guy At All (Kini Natteru Hito ga Otoko Janakatta)",
  "Studio: CloverWorks",
  "Genre/Status: Romance, Music, Girls' Love / Upcoming TV Series",
  "Release: Januari 2027",
].join("\n");
const QUESTION = "Kira-kira lagu rock klasik apa yang paling cocok buat nemenin momen pertama kali Aya sadar siapa sosok Koga sebenarnya?";
const COPYRIGHT = "© Sumiko Arai / KADOKAWA / The Guy She Was Interested In Wasn't a Guy At All Production Committee";
const DISCLAIMER = "This content is for informational and entertainment purposes only.";
const HASHTAGS = "#theguyshewasinterestedinwasntaguyatall #kininatteruhitogaotokojanakatta #sumikoarai #anime2027 #cloverworks";
const HEADLINE = "Aroma Toko CD, Headphone yang Berbagi Suara, dan Romansa Monokrom Kiga-san yang Akhirnya Bergerak";

/** The caption the user expects (from their own Gemini output), starting at the hook. */
const EXPECTED = [HOOK, BODY, METADATA, QUESTION, COPYRIGHT, DISCLAIMER, HASHTAGS].join("\n\n");
const MODEL_OUTPUT = [`## ${HEADLINE}`, EXPECTED].join("\n\n");

const GROUNDING = [{
  groundingChunks: [
    { web: { uri: "https://example.test/crunchyroll", title: "crunchyroll.com" } },
    // A copyright line counts only from a result about the work itself (its title names the work).
    { web: { uri: "https://example.test/natalie", title: "The Guy She Was Interested In Wasn't a Guy At All: visual pertama | natalie.mu" } },
  ],
  groundingSupports: [
    { segment: { text: "Studio: CloverWorks" }, groundingChunkIndices: [0, 1] },
    { segment: { text: "Release: Januari 2027" }, groundingChunkIndices: [0] },
    { segment: { text: "membawa estetika hijau neon-hitam khas karya Sumiko Arai langsung ke layar kaca" }, groundingChunkIndices: [1] },
    { segment: { text: COPYRIGHT }, groundingChunkIndices: [1] },
  ],
  webSearchQueries: ["The Guy She Was Interested In Wasn't a Guy At All anime studio"],
}];

function mockAI(content: string, extra: Record<string, unknown> = {}, capture?: (body: any) => void) {
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.endsWith("/chat/completions")) return new Response("{}", { status: 404 });
    capture?.(JSON.parse(String(init?.body ?? "{}")));
    return new Response(JSON.stringify({ choices: [{ message: { content } }], ...extra }), { status: 200 });
  }) as typeof fetch;
}

const GEMINI = { apiBase: "https://ai.test/v1", apiKey: "test-key", model: "gemini/gemini-3.8-flash" };

describe("MOKULTUR CAPTION with Gemini + Google Search", () => {
  it("reproduces the user's expected caption: headline becomes the title, caption starts at the hook", async () => {
    mockAI(MODEL_OUTPUT, { vertex_ai_grounding_metadata: GROUNDING });
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: CONTEXT, useAI: true, aiConfig: GEMINI });
    expect(r.usedAI).toBe(true);
    expect(r.caption.headline).toBe(HEADLINE);
    expect(r.caption.renderedCaption).toBe(EXPECTED);
    expect(r.caption.renderedCaption.startsWith("##")).toBe(false);
    expect(r.provenance.studio).toMatchObject({ status: "web_grounded", value: "CloverWorks", sourceUrl: "https://example.test/crunchyroll" });
    expect(r.provenance.release.status).toBe("web_grounded");
    expect(r.provenance.copyright).toMatchObject({ status: "web_grounded", sourceUrl: "https://example.test/natalie" });
    expect(r.copyrightSuggestions).toEqual([]);
    expect(r.webGrounding?.sources.map((s) => s.uri)).toEqual(["https://example.test/crunchyroll", "https://example.test/natalie"]);
  });

  it("keeps every analysis paragraph instead of dropping all but the first", async () => {
    const second = "Arai juga dikenal lewat panel monokrom yang terasa seperti sampul album indie.";
    mockAI(MODEL_OUTPUT.replace(BODY, `${BODY}\n\n${second}`), { vertex_ai_grounding_metadata: GROUNDING });
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: CONTEXT, useAI: true, aiConfig: GEMINI });
    expect(r.caption.body).toBe(`${BODY}\n\n${second}`);
    expect(r.caption.engagement).toBe(QUESTION);
  });

  it("drops unsourced facts and offers unsourced copyright as a suggestion", async () => {
    mockAI(MODEL_OUTPUT.replace("Sumiko Arai", "Penulis Lain").replace(COPYRIGHT, "© Penulis Lain / Penerbit X"), { vertex_ai_grounding_metadata: [{
      groundingChunks: [{ web: { uri: "https://example.test/a", title: "a.test" } }],
      groundingSupports: [{ segment: { text: "Release: Januari 2027" }, groundingChunkIndices: [0] }],
    }] });
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: CONTEXT, useAI: true, aiConfig: GEMINI });
    // Unknown studio: no "Studio:" line at all (never "Tidak terverifikasi").
    expect(r.caption.metadata.studio).toBe("");
    expect(r.caption.renderedCaption).not.toContain("Studio:");
    expect(r.caption.metadata.release).toBe("Januari 2027");
    expect(r.caption.copyright).toEqual([]);
    expect(r.copyrightSuggestions).toEqual(["© Penulis Lain / Penerbit X"]);
    expect(r.caption.renderedCaption).not.toContain("Penerbit X");
  });

  it("asks Gemini to search, with enough tokens for its reasoning; other models are unchanged", async () => {
    let body: any;
    mockAI(MODEL_OUTPUT, {}, (b) => { body = b; });
    await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: CONTEXT, useAI: true, aiConfig: { ...GEMINI, maxTokens: 1000 }, customNotes: "Gaya santai", additionalInstruction: "Utamakan konteks" });
    expect(body.tools).toEqual([{ googleSearch: {} }]);
    expect(body.max_tokens).toBeGreaterThanOrEqual(4096);
    expect(body.messages[0].content).toContain('trigger "MOKULTUR CAPTION"');
    expect(body.messages[1].content).toContain("Gaya santai");
    expect(body.messages[1].content).toContain("Utamakan konteks");
    expect(body.messages[1].content).toContain("Google Search");
    expect(body.messages[1].content).not.toContain("—");

    mockAI(MODEL_OUTPUT, {}, (b) => { body = b; });
    await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: CONTEXT, useAI: true, aiConfig: { ...GEMINI, model: "MiniMax-M2.7-highspeed", maxTokens: 1000 } });
    expect(body.tools).toBeUndefined();
    expect(body.max_tokens).toBe(1000);

    mockAI(MODEL_OUTPUT, {}, (b) => { body = b; });
    await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: CONTEXT, useAI: true, aiConfig: { ...GEMINI, webSearch: false } });
    expect(body.tools).toBeUndefined();
  });

  it("strips reasoning blocks and reads OpenAI-style url citations", () => {
    expect(supportsWebSearch("gemini/gemini-3.8-flash")).toBe(true);
    expect(supportsWebSearch("gpt-4o-mini")).toBe(false);
    const g = parseWebGrounding({ choices: [{ message: { annotations: [{ type: "url_citation", url_citation: { url: "https://x.test", title: "x.test" } }] } }] });
    expect(g?.sources).toEqual([{ title: "x.test", uri: "https://x.test" }]);
    expect(parseWebGrounding({ choices: [{ message: {} }] })).toBeUndefined();
  });

  it("parses a reply wrapped in a <think> block", async () => {
    mockAI(`<think>cari studio dulu</think>\n${MODEL_OUTPUT}`, { vertex_ai_grounding_metadata: GROUNDING });
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: CONTEXT, useAI: true, aiConfig: GEMINI });
    expect(r.caption.headline).toBe(HEADLINE);
    expect(r.caption.renderedCaption).toBe(EXPECTED);
  });
});
