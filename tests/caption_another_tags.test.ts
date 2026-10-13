// DB-free: only the caption-engine package is imported. fetch and web search are mocked,
// so no network or database is touched.
import { describe, expect, it, afterEach, beforeEach } from "bun:test";
import {
  captionEngine,
  metadataResolver,
  findKnowledgeBaseEntry,
  pickJikanCandidate,
  pickJikanCandidates,
  resultMatchesTitle,
  parseResearchItems,
  NullSearchProvider,
  buildCaptionTags,
  formatCaptionCategory,
  MIN_FACT_CONFIDENCE,
  type WebSearchProvider,
} from "../packages/caption-engine/src";
import { MOKULTUR_CAPTION, MOKULTUR_DISCLAIMER } from "./helpers/mokultur-caption";

const originalFetch = globalThis.fetch;
const originalSearch = metadataResolver.webSearch;
let fetchCalls: string[] = [];

beforeEach(() => {
  fetchCalls = [];
  metadataResolver.setWebSearchProvider(new NullSearchProvider());
  // Any non-AI fetch (e.g. Jikan) fails loudly in tests that don't expect it.
  globalThis.fetch = (async (input: any) => {
    const url = String(input instanceof Request ? input.url : input);
    fetchCalls.push(url);
    throw new Error(`Unexpected fetch: ${url}`);
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  metadataResolver.setWebSearchProvider(originalSearch);
});

const AI = { apiBase: "https://ai.test/v1", apiKey: "test-key", model: "m" };
function mockAI(content: string, onOther?: (url: string) => Response) {
  globalThis.fetch = (async (input: any) => {
    const url = String(input instanceof Request ? input.url : input);
    fetchCalls.push(url);
    if (url.endsWith("/chat/completions")) {
      return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
    }
    if (onOther) return onOther(url);
    throw new Error(`Unexpected fetch: ${url}`);
  }) as typeof fetch;
}

const jikanItem = (o: { id: number; title: string; english?: string; studios: string[]; type?: string }) => ({
  mal_id: o.id, url: `https://myanimelist.net/anime/${o.id}`, title: o.title, title_english: o.english ?? null,
  type: o.type ?? "TV", status: "Finished Airing", studios: o.studios.map((name) => ({ name })),
  genres: [{ name: "Horror" }, { name: "Mystery" }], aired: { from: "2012-01-10T00:00:00+00:00" }, year: 2012,
});
const ANOTHER = jikanItem({ id: 11111, title: "Another", studios: ["P.A. Works"] });

// ---------------------------------------------------------------------------
describe("Another: knowledge base", () => {
  it("resolves the exact title to P.A. Works with provenance and high confidence", async () => {
    const f = await metadataResolver.resolveFacts("Another");
    expect(f?.entityType).toBe("anime");
    expect(f?.title?.value).toBe("Another");
    expect(f?.studio?.value).toBe("P.A. Works");
    expect(f?.studio?.source).toBe("knowledge_base");
    expect(f?.studio?.sourceUrl).toBe("https://myanimelist.net/anime/11111/Another");
    expect(f!.studio!.confidence).toBeGreaterThanOrEqual(MIN_FACT_CONFIDENCE);
    expect(f?.release?.value).toBe("2012-01-10");
    expect(f?.copyright).toBeUndefined(); // copyright not verified, never invented
    expect(fetchCalls).toEqual([]); // KB hit, no Jikan call
  });

  it("matches case/punctuation variants of the exact title only", () => {
    expect(findKnowledgeBaseEntry("  ANOTHER ")?.facts.studio?.value).toBe("P.A. Works");
    expect(findKnowledgeBaseEntry("Another!")?.facts.studio?.value).toBe("P.A. Works");
    expect(findKnowledgeBaseEntry("Another Eden")).toBeUndefined();
    expect(findKnowledgeBaseEntry("another day in tokyo")).toBeUndefined();
  });

  it("never fires from free-form context containing the word 'another'", async () => {
    mockAI([
      "## Musim Baru", "Ada satu lagi kabar.", "Studio mengumumkan another season untuk seri lain.",
      "Anime/Film: TBA\nStudio: TBA\nGenre/Status: TBA\nRelease: TBA", "Kamu nonton?",
      "This content is for informational and entertainment purposes only.", "#a #b #c #d #e",
    ].join("\n\n"));
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION,
      context: "Studio announces another season of a different show", useAI: true, aiConfig: AI,
    });
    expect(r.caption.metadata.studio).not.toBe("P.A. Works");
    expect(r.provenance.studio.status).not.toBe("verified");
  });
});

// ---------------------------------------------------------------------------
describe("Another: Jikan fuzzy rejection", () => {
  it("accepts the exact 'Another' entry", () => {
    const c = pickJikanCandidate("Another", [ANOTHER]);
    expect(c?.score).toBe(1);
    expect(c?.facts.studio?.value).toBe("P.A. Works");
    expect(c?.facts.studio?.source).toBe("jikan");
    expect(c?.facts.studio?.sourceUrl).toBe("https://myanimelist.net/anime/11111");
  });

  it("rejects substring matches for a single-word title (would pass the 0.85 threshold otherwise)", () => {
    const wrong = jikanItem({ id: 1, title: "Another Day", studios: ["Wrong Studio"] });
    expect(pickJikanCandidate("Another", [wrong])).toBeNull();
    // Multi-word titles keep the existing substring tolerance.
    const sub = jikanItem({ id: 2, title: "Chainsaw Man Season 2", studios: ["MAPPA"] });
    expect(pickJikanCandidate("Chainsaw Man Season", [sub])?.score).toBe(0.9);
  });

  it("picks the exact entry out of mixed results", () => {
    const list = [
      jikanItem({ id: 1, title: "Another Day", studios: ["Wrong Studio"] }),
      ANOTHER,
      jikanItem({ id: 3, title: "Another: The Other", studios: ["P.A. Works"], type: "OVA" }),
    ];
    const res = pickJikanCandidates("Another", list);
    expect(res.length).toBe(1);
    expect(res[0].facts.studio?.value).toBe("P.A. Works");
  });

  it("returns nothing when exact matches disagree on studio", () => {
    const list = [ANOTHER, jikanItem({ id: 9, title: "Another", studios: ["Other Studio"] })];
    expect(pickJikanCandidates("Another", list)).toEqual([]);
  });

  it("searchJikan rejects a fuzzy-only Jikan response end-to-end", async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({
      data: [jikanItem({ id: 1, title: "Another Day", studios: ["Wrong Studio"] })],
    }), { status: 200 })) as unknown as typeof fetch;
    expect(await metadataResolver.searchJikan("Another")).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
describe("Another: web research provenance", () => {
  const item = (title: string, snippet: string, link: string) => ({ title, snippet, link });

  it("single-word title must be the result's own title", () => {
    expect(resultMatchesTitle("Another", item("Another (TV) - MyAnimeList.net", "", "https://x"))).toBe(true);
    expect(resultMatchesTitle("Another", item("Another | Anime-Planet", "", "https://x"))).toBe(true);
    expect(resultMatchesTitle("Another", item("Another Eden anime adaptation", "", "https://x"))).toBe(false);
    expect(resultMatchesTitle("Another", item("Yet another anime studio closes", "", "https://x"))).toBe(false);
  });

  it("keeps research values as low-confidence google_search candidates with source URL", () => {
    const c = parseResearchItems("Another", [
      item("Another (TV) - MyAnimeList.net", "Horror anime. Studios: P.A. Works, Aired: Jan 10, 2012", "https://myanimelist.net/anime/11111"),
      item("Another - Anime-Planet", "Studios: P.A. Works, aired 2012", "https://anime-planet.com/anime/another"),
    ]);
    expect(c?.facts.studio?.value).toBe("P.A. Works");
    expect(c?.facts.studio?.source).toBe("google_search");
    expect(c?.facts.studio?.sourceUrl).toBe("https://myanimelist.net/anime/11111");
    // Two results agree, so confidence gets a small bump.
    expect(c!.facts.studio!.confidence).toBeGreaterThan(0.5);
    expect(c!.facts.studio!.confidence).toBeLessThan(MIN_FACT_CONFIDENCE);
  });
});

// ---------------------------------------------------------------------------
describe("Another: caption generation", () => {
  const MODEL = [
    "## Another dan Kutukan Kelas 3-3",
    "Ada rasa dingin yang muncul setiap kali nama Misaki Mei disebut.",
    "Koichi pindah ke sekolah baru dan perlahan menyadari kelasnya menyimpan rahasia mematikan.",
    // Model tries to invent a wrong studio and a non-anime genre.
    "Anime/Film: Another\nStudio: Madhouse\nGenre/Status: Thriller / Suspense\nRelease: 2011",
    "Adegan mana yang paling bikin kamu merinding?",
    "This content is for informational and entertainment purposes only.",
    "#another #horror #anime #mokultur #misakimei",
  ].join("\n\n");

  it("renders verified KB studio with provenance and keeps the caption format", async () => {
    mockAI(MODEL);
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION,
      context: "Ulasan horor sekolah klasik", fallbackTitle: "Another", useAI: true, aiConfig: AI,
    });
    expect(r.caption.metadata.studio).toBe("P.A. Works");
    expect(r.provenance.studio).toMatchObject({
      status: "verified", value: "P.A. Works", source: "knowledge_base",
      sourceUrl: "https://myanimelist.net/anime/11111/Another",
    });
    expect(r.provenance.studio.confidence!).toBeGreaterThanOrEqual(MIN_FACT_CONFIDENCE);
    expect(r.warnings.some((w) => w.field === "studio" && w.code === "studio_overridden" && w.modelValue === "Madhouse")).toBe(true);
    expect(r.research).toBeUndefined(); // all fields verified, no web research needed
    expect(r.caption.renderedCaption).toBe([
      "Ada rasa dingin yang muncul setiap kali nama Misaki Mei disebut.",
      "Koichi pindah ke sekolah baru dan perlahan menyadari kelasnya menyimpan rahasia mematikan.",
      "Anime/Film: Another\nStudio: P.A. Works\nGenre/Status: Horror / Mystery / Completed\nRelease: 2012-01-10",
      "Adegan mana yang paling bikin kamu merinding?",
      "This content is for informational and entertainment purposes only.",
      "#another #horror #anime #mokultur #misakimei",
    ].join("\n\n"));
    // Tags come from entityType (anime), not from the model's "Film / Thriller".
    expect(r.tags).toEqual(["Know Your Culture", "Anime"]);
    expect(r.category).toBe("Know Your Culture, Anime");
  });

  it("does not run web research when KB already verified everything", async () => {
    let searched = 0;
    const spy: WebSearchProvider = {
      name: "spy", isConfigured: () => true,
      async search() { searched++; return { status: "no_result", items: [] }; },
    };
    metadataResolver.setWebSearchProvider(spy);
    mockAI(MODEL);
    await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: "x", fallbackTitle: "Another", useAI: true, aiConfig: AI });
    expect(searched).toBe(0);
  });
});

// ---------------------------------------------------------------------------
describe("deterministic caption tags", () => {
  it("always starts with the brand category (Mokultur: Know Your Culture); Anime/Film only for matching entityType", () => {
    const always = MOKULTUR_CAPTION.brandCategory;
    expect(buildCaptionTags("anime", undefined, always)).toEqual(["Know Your Culture", "Anime"]);
    expect(buildCaptionTags("film", undefined, always)).toEqual(["Know Your Culture", "Film"]);
    for (const t of ["person", "studio", "company", "event", "general", undefined, null] as const) {
      expect(buildCaptionTags(t, undefined, always)).toEqual(["Know Your Culture"]);
    }
    expect(formatCaptionCategory("film", undefined, always)).toBe("Know Your Culture, Film");
    expect(formatCaptionCategory(undefined, undefined, always)).toBe("Know Your Culture");
    // A workspace without a brand category gets only the kind of work.
    expect(buildCaptionTags("anime")).toEqual(["Anime"]);
    expect(formatCaptionCategory("film", undefined, "Otaku Update")).toBe("Otaku Update, Film");
  });

  it("AI output cannot change the main tags", async () => {
    mockAI([
      "## Perfect Blue", "Hook yang cukup panjang di sini.", "Body yang cukup panjang di sini.",
      "Anime/Film: Perfect Blue\nStudio: Madhouse\nGenre/Status: Anime / Series\nRelease: 1997",
      "Tanya?", "This content is for informational and entertainment purposes only.",
      "#anime #series #a #b #c",
    ].join("\n\n"));
    const film = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: "Perfect Blue karya Satoshi Kon", useAI: true, aiConfig: AI });
    expect(film.facts.entityType).toBe("film");
    expect(film.tags).toEqual(["Know Your Culture", "Film"]);
  });

  it("non-work entity gets only Know Your Culture even if the model writes Anime", async () => {
    mockAI([
      "## Kabar", "Hook yang cukup panjang di sini.", "Body yang cukup panjang di sini.",
      "Anime/Film: TBA\nStudio: TBA\nGenre/Status: Anime / News\nRelease: TBA",
      "Tanya?", "This content is for informational and entertainment purposes only.", "#a #b #c #d #e",
    ].join("\n\n"));
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION,
      context: "Seorang seiyuu mengumumkan hiatus", useAI: true, aiConfig: AI,
      verifiedFacts: { entityType: "person" },
    });
    expect(r.tags).toEqual(["Know Your Culture"]);
    expect(r.category).toBe("Know Your Culture");
  });

  it("deterministic (no-AI) path also returns policy tags", async () => {
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: "Another", fallbackTitle: "Another", useAI: false });
    expect(r.usedAI).toBe(false);
    expect(r.caption.metadata.studio).toBe("P.A. Works");
    expect(r.tags).toEqual(["Know Your Culture", "Anime"]);
  });
});
