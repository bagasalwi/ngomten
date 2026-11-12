/**
 * A content's own name is not a work's title, and an issue number is not a hashtag (12 Nov 2026).
 *
 * The comic-fact posts ("Doctor Doom Memang Jahat, Namun…") have no Identitas, so the caption's
 * data block fell back to the content's name: "Anime/Film: Doctor Doom Memang Jahat, Namun Ia
 * Pernah Menangis Di Reruntuhan Menara Kembar". In three weeks that fallback wrote 39 captions and
 * not one of them named a work (headlines, "X Post 2116…", file names, template names). The issue
 * numbers in their body ("The Amazing Spider-Man #36", "#C-56") came out as hashtags "#36", "#c".
 * DB-free, no network: every fetch is mocked.
 */
import { afterEach, describe, expect, it } from "bun:test";
import { captionEngine, metadataResolver, NullSearchProvider } from "../packages/caption-engine/src";
import { MOKULTUR_CAPTION } from "./helpers/mokultur-caption";

const originalFetch = globalThis.fetch;
const originalProvider = metadataResolver.webSearch;
afterEach(() => {
  globalThis.fetch = originalFetch;
  metadataResolver.setWebSearchProvider(originalProvider);
});

/** Jikan finds nothing, the AI answers `ai`; anything else fails the test. */
function mockNetwork(ai: string, onAI?: (body: any) => void) {
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://api.jikan.moe/")) return new Response(JSON.stringify({ data: [] }), { status: 200 });
    if (url.endsWith("/chat/completions")) {
      onAI?.(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify({ choices: [{ message: { content: ai } }] }), { status: 200 });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  }) as typeof fetch;
  metadataResolver.setWebSearchProvider(new NullSearchProvider());
}

const AI = { apiBase: "https://ai.test/v1", apiKey: "test-key", model: "m" };
const HEADLINE = "Doctor Doom Memang Jahat, Namun Ia Pernah Menangis Di Reruntuhan Menara Kembar";
const REFERENCE = "Doctor Doom itu penjahat paling kejam di Marvel, tapi di komik The Amazing Spider-Man (vol. 2) #36 terbitan Desember 2001 ia digambarkan meneteskan air mata.";

/** What the model wrote on 12 Nov: the content's name as the work, the issue numbers in the body. */
const aiCaption = (titleLine: string, tags = "#doctordoom #spiderman #marvelcomics #jmichaelstraczynski #johnromitajr") => [
  "## Doctor Doom Menangis di Reruntuhan Menara Kembar",
  "Doctor Doom pernah digambarkan meneteskan air mata di The Amazing Spider-Man (vol. 2) #36 yang terbit Desember 2001.",
  "Komik ini mengangkat tragedi 11 September. Bandingkan dengan All-New Collectors' Edition #C-56 atau Green Lantern #0 dan Ms. Marvel #1.",
  titleLine,
  "Kamu masuk tim yang mana?",
  "This content is for informational and entertainment purposes only.",
  tags,
].filter(Boolean).join("\n\n");

describe("nama konten bukan judul karya", () => {
  it("a headline the model echoes as the work is left out of the data block", async () => {
    mockNetwork(aiCaption(`Anime/Film: ${HEADLINE}`));
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: REFERENCE, fallbackTitle: HEADLINE, useAI: true, aiConfig: AI });
    expect(r.caption.metadata.title).toBe("");
    expect(r.caption.renderedCaption).not.toContain("Anime/Film:");
    expect(r.provenance.title).toMatchObject({ status: "editorial_fallback", value: "", source: "omitted" });
  });

  it("the model is not handed the content's name as the work's title", async () => {
    let prompt = "";
    mockNetwork(aiCaption(""), (body) => { prompt = JSON.stringify(body); });
    await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: REFERENCE, fallbackTitle: HEADLINE, useAI: true, aiConfig: AI });
    expect(prompt).toContain("RESEARCH/EDITORIAL FALLBACK");
    expect(prompt).not.toContain(`Anime/Film: ${HEADLINE}`);
    expect(prompt).toContain("Anime/Film: (tidak diketahui: jangan tulis baris ini)");
  });

  it("other content names that are not works: a template's name, a news headline", async () => {
    for (const name of ["Kutipan + Gambar", "Capcom Konfirmasi Kebocoran Data, 11,77 Juta Akun Terdampak"]) {
      mockNetwork(aiCaption(`Anime/Film: ${name}`));
      const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: REFERENCE, fallbackTitle: name, useAI: true, aiConfig: AI });
      expect(r.caption.metadata.title).toBe("");
    }
  });

  it("a title the reference or Identitas names is still written when no lookup knows it", async () => {
    // "Anime: Dandelion Hours" in the reference reaches the engine as the title hint.
    mockNetwork(aiCaption("Anime/Film: Dandelion Hours"));
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: "Trailer pertamanya baru dirilis.", titleHint: "Dandelion Hours", fallbackTitle: HEADLINE, useAI: true, aiConfig: AI });
    expect(r.caption.metadata.title).toBe("Dandelion Hours");
    expect(r.provenance.title).toMatchObject({ status: "editorial_fallback", source: "input_title" });
  });

  it("a content named after a work the text is about keeps its title (the source names it)", async () => {
    mockNetwork(aiCaption("Anime/Film: Dandelion Hours"));
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: "Trailer pertama Dandelion Hours dirilis.", fallbackTitle: "Dandelion Hours", useAI: true, aiConfig: AI });
    expect(r.caption.metadata.title).toBe("Dandelion Hours");
    expect(r.provenance.title).toMatchObject({ status: "grounded_source" });
  });
});

describe("nomor edisi bukan hashtag", () => {
  it("\"#36\", \"#C-56\", \"#0\" and \"#1\" in the body are not hashtags", async () => {
    mockNetwork(aiCaption(""));
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: REFERENCE, useAI: true, aiConfig: AI });
    expect(r.caption.hashtags).toEqual(["#doctordoom", "#spiderman", "#marvelcomics", "#jmichaelstraczynski", "#johnromitajr"]);
    expect(r.caption.renderedCaption).toContain("The Amazing Spider-Man (vol. 2) #36");
  });

  it("tags with digits and letters, and Japanese ones, stay", async () => {
    mockNetwork(aiCaption("", "#86eightysix #2026anime #ミレイ #jpop #mokultur"));
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: REFERENCE, useAI: true, aiConfig: AI });
    expect(r.caption.hashtags).toEqual(["#86eightysix", "#2026anime", "#ミレイ", "#jpop", "#mokultur"]);
  });

  it("a number written as a tag is replaced by the usual fillers", async () => {
    mockNetwork(aiCaption("", "#36 #doctordoom #spiderman #marvelcomics #2001"));
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: REFERENCE, useAI: true, aiConfig: AI });
    expect(r.caption.hashtags.slice(0, 3)).toEqual(["#doctordoom", "#spiderman", "#marvelcomics"]);
    expect(r.caption.hashtags).toHaveLength(5);
    expect(r.caption.hashtags.some((tag) => /^#\d+$/.test(tag))).toBe(false);
  });
});
