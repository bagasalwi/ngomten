/**
 * DB-free tests for editorial fallback metadata + Google research fallback.
 * No network: every fetch is mocked, the web search provider is injected.
 */
import { describe, expect, it, afterEach, beforeEach } from "bun:test";
import {
  captionEngine,
  metadataResolver,
  enforceVerifiedMetadata,
  renderStructuredCaption,
  validateStructuredCaption,
  buildEditorialFallback,
  usableFact,
  mergeFacts,
  EDITORIAL_FALLBACK,
  GoogleCustomSearchProvider,
  NullSearchProvider,
  buildResearchQueries,
  parseResearchItems,
  researchMetadata,
  MIN_FACT_CONFIDENCE,
  type WebSearchProvider,
  type WebSearchItem,
} from "../packages/caption-engine/src";
import { MOKULTUR_CAPTION, MOKULTUR_DISCLAIMER } from "./helpers/mokultur-caption";

const originalFetch = globalThis.fetch;
const originalProvider = metadataResolver.webSearch;
const ENV_KEYS = ["GOOGLE_CUSTOM_SEARCH_API_KEY", "GOOGLE_CUSTOM_SEARCH_CX"] as const;
const savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of ENV_KEYS) { savedEnv[k] = process.env[k]; delete process.env[k]; }
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  metadataResolver.setWebSearchProvider(originalProvider);
  for (const k of ENV_KEYS) { if (savedEnv[k] === undefined) delete process.env[k]; else process.env[k] = savedEnv[k]; }
});

/** Fetch mock: Jikan returns nothing, AI returns `ai`, anything else fails the test. */
function mockNetwork(ai?: string, onAI?: (body: any) => void) {
  const calls: string[] = [];
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    if (url.startsWith("https://api.jikan.moe/")) return new Response(JSON.stringify({ data: [] }), { status: 200 });
    if (ai !== undefined && url.endsWith("/chat/completions")) {
      onAI?.(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify({ choices: [{ message: { content: ai } }] }), { status: 200 });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  }) as typeof fetch;
  return calls;
}

class MockSearch implements WebSearchProvider {
  readonly name = "mock_search";
  queries: string[] = [];
  constructor(private byTier: WebSearchItem[][]) {}
  isConfigured() { return true; }
  async search(q: string) {
    this.queries.push(q);
    const items = this.byTier[this.queries.length - 1] ?? [];
    return items.length ? { status: "ok" as const, items } : { status: "no_result" as const, items: [] };
  }
}

const AI = { apiBase: "https://ai.test/v1", apiKey: "test-key", model: "m" };

const AI_OUTPUT_UNKNOWN = [
  "## Dandelion Hours dan Musim yang Tertunda",
  "Ada judul baru yang mulai ramai dibicarakan di linimasa.",
  "Detail produksinya belum banyak dibuka, tapi antusiasme penonton sudah terasa.",
  "Anime/Film: Dandelion Hours\nStudio: Studio Kumo Ajaib\nGenre/Status: Fantasy / Airing\nRelease: 2027-01-05",
  "Kamu bakal nonton ini begitu tayang?",
  "© Kumo Ajaib / Dandelion Project",
  "This content is for informational and entertainment purposes only.",
  "#anime #dandelionhours #mokultur #popculture #update",
].join("\n\n");

describe("editorial fallback metadata", () => {
  it("fills every metadata field with explicit, non-specific fallback values", () => {
    const fb = buildEditorialFallback(undefined, "Dandelion Hours");
    expect(fb).toEqual({
      title: "Dandelion Hours", titleFromInput: true,
      studio: EDITORIAL_FALLBACK.studio, genreStatus: "Anime / Pop Culture",
      release: "Belum diumumkan", copyright: [],
    });
    expect(buildEditorialFallback("film").genreStatus).toBe("Film / Pop Culture");
    expect(buildEditorialFallback("person", "Kana Hanazawa").copyright).toEqual([]);
    expect(buildEditorialFallback().title).toBe("Tidak terverifikasi");
  });

  it("never treats editorial fallback values as verified facts", () => {
    for (const v of Object.values(EDITORIAL_FALLBACK)) {
      expect(usableFact({ value: v, source: "content_metadata", confidence: 1 })).toBeUndefined();
    }
    const merged = mergeFacts({ studio: { value: "Tidak terverifikasi", source: "manual", confidence: 1 } },
      { studio: { value: "Madhouse", source: "jikan", confidence: 0.95 } });
    expect(merged.studio?.value).toBe("Madhouse");
  });

  it("produces a caption with no empty metadata, flags every fallback field, and keeps the format", async () => {
    mockNetwork(AI_OUTPUT_UNKNOWN);
    metadataResolver.setWebSearchProvider(new NullSearchProvider());
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION,
      context: "Trailer pertama Dandelion Hours dirilis.", useAI: true, aiConfig: AI,
      fallbackTitle: "Dandelion Hours",
    });
    const m = r.caption.metadata;
    expect(m).toEqual({
      title: "Dandelion Hours", studio: "Tidak terverifikasi",
      genreStatus: "Anime / Pop Culture", release: "Belum diumumkan",
    });
    for (const v of Object.values(m)) expect(v).not.toBe("");
    // Invented studio/release/copyright from the model are rejected and reported.
    expect(r.caption.renderedCaption).not.toContain("Kumo Ajaib");
    expect(r.caption.renderedCaption).not.toContain("2027-01-05");
    expect(r.caption.copyright).toEqual([]);
    const codes = r.warnings.map((w) => w.code);
    expect(codes).toContain("studio_unverified");
    expect(codes).toContain("copyright_unverified");
    expect(codes).toContain("studio_editorial_fallback");
    expect(codes).toContain("release_editorial_fallback");
    // Title echoed from the input title: not a verified fact, but not flagged as invented either.
    expect(r.provenance.title).toMatchObject({ status: "grounded_source", source: "source_text" });
    expect(r.provenance.copyright.status).toBe("editorial_fallback");
    expect(r.facts.studio).toBeUndefined();
    expect(r.research?.status).toBe("not_configured");
    // Renderer format: same sections, same order, same spacing.
    expect(r.caption.renderedCaption).toBe([
      "Ada judul baru yang mulai ramai dibicarakan di linimasa.",
      "Detail produksinya belum banyak dibuka, tapi antusiasme penonton sudah terasa.",
      "Anime/Film: Dandelion Hours\nStudio: Tidak terverifikasi\nGenre/Status: Anime / Pop Culture\nRelease: Belum diumumkan",
      "Kamu bakal nonton ini begitu tayang?",
      "This content is for informational and entertainment purposes only.",
      "#anime #dandelionhours #mokultur #popculture #update",
    ].join("\n\n"));
    expect(validateStructuredCaption(r.caption).isValid).toBe(true);
  });

  it("deterministic (no AI) path also fills metadata", async () => {
    mockNetwork();
    metadataResolver.setWebSearchProvider(new NullSearchProvider());
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: "Kabar kultur pop", useAI: false });
    expect(r.usedAI).toBe(false);
    expect(r.caption.metadata).toEqual({
      title: "Tidak terverifikasi", studio: "Tidak terverifikasi",
      genreStatus: "Anime / Pop Culture", release: "Belum diumumkan",
    });
    expect(r.caption.renderedCaption).toContain("Anime/Film: Tidak terverifikasi");
  });

  it("sends verified facts AND a labelled editorial fallback block to the AI", async () => {
    let body: any;
    mockNetwork(AI_OUTPUT_UNKNOWN, (b) => (body = b));
    metadataResolver.setWebSearchProvider(new NullSearchProvider());
    await captionEngine.generate({ ...MOKULTUR_CAPTION,
      context: "Trailer Dandelion Hours", useAI: true, aiConfig: AI, fallbackTitle: "Dandelion Hours",
      verifiedFacts: { studio: { value: "Studio Bind", source: "manual", confidence: 1 } },
    });
    const user = body.messages.find((m: any) => m.role === "user").content as string;
    expect(user).toContain("VERIFIED FACTS");
    expect(user).toContain("Studio: Studio Bind");
    expect(user).toContain("RESEARCH/EDITORIAL FALLBACK (BUKAN fakta terverifikasi");
    expect(user).toContain("Release: Belum diumumkan");
  });
});

describe("verified facts always win", () => {
  it("over model output, research candidates and editorial fallback", () => {
    const caption = {
      headline: "H x", hook: "Hook yang cukup panjang.", body: "Body yang cukup panjang.",
      metadata: { title: "Wrong", studio: "Wrong Studio", genreStatus: "Wrong", release: "1900" },
      engagement: "?", copyright: ["© Wrong"], disclaimer: "This content is for informational and entertainment purposes only.",
      hashtags: ["#a", "#b", "#c", "#d", "#e"], renderedCaption: "",
    };
    const facts = {
      title: { value: "Frieren", source: "manual" as const, confidence: 1 },
      studio: { value: "Madhouse", source: "jikan" as const, confidence: 0.95 },
      copyright: [{ value: "© Kanehito Yamada, Tsukasa Abe / Shogakukan / Frieren Project", source: "manual" as const, confidence: 1 }],
    };
    const { caption: out, provenance } = enforceVerifiedMetadata(caption, facts, "", {
      research: { studio: { value: "Studio Research", source: "google_search", confidence: 0.6 },
                  release: { value: "2023-09-29", source: "google_search", sourceUrl: "https://example.org/f", confidence: 0.5 } },
      fallback: buildEditorialFallback("anime", "Frieren"),
    });
    expect(out.metadata.title).toBe("Frieren");
    expect(out.metadata.studio).toBe("Madhouse");
    expect(provenance.studio.status).toBe("verified");
    expect(out.metadata.release).toBe("2023-09-29");
    expect(provenance.release).toMatchObject({ status: "research_unverified", sourceUrl: "https://example.org/f" });
    expect(out.metadata.genreStatus).toBe("Anime / Pop Culture");
    expect(out.copyright).toEqual(["© Kanehito Yamada, Tsukasa Abe / Shogakukan / Frieren Project"]);
    expect(out.renderedCaption).toBe(renderStructuredCaption(out));
  });

  it("skips web research entirely when all fields are verified", async () => {
    mockNetwork();
    const search = new MockSearch([]);
    metadataResolver.setWebSearchProvider(search);
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: "Perfect Blue", useAI: false });
    expect(search.queries).toEqual([]);
    expect(r.research).toBeUndefined();
    expect(r.caption.metadata.studio).toBe("Madhouse");
  });
});

describe("Google Custom Search provider (mocked, no network)", () => {
  it("returns not_configured without calling fetch when env vars are missing", async () => {
    let called = false;
    globalThis.fetch = (async () => { called = true; return new Response("{}"); }) as any;
    const p = new GoogleCustomSearchProvider();
    expect(p.isConfigured()).toBe(false);
    const r = await p.search("\"Frieren\" anime studio");
    expect(r.status).toBe("not_configured");
    expect(r.items).toEqual([]);
    expect(called).toBe(false);
    const rr = await researchMetadata(p, "Frieren");
    expect(rr.status).toBe("not_configured");
    expect(called).toBe(false);
  });

  it("calls the JSON API with env credentials and never leaks the key on errors", async () => {
    process.env.GOOGLE_CUSTOM_SEARCH_API_KEY = "fake-key-123";
    process.env.GOOGLE_CUSTOM_SEARCH_CX = "fake-cx";
    let url = "";
    globalThis.fetch = (async (input: any) => {
      url = String(input);
      return new Response("quota", { status: 429 });
    }) as any;
    const p = new GoogleCustomSearchProvider();
    const r = await p.search("\"Frieren\" anime studio");
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe("https://customsearch.googleapis.com/customsearch/v1");
    expect(u.searchParams.get("cx")).toBe("fake-cx");
    expect(u.searchParams.get("q")).toBe("\"Frieren\" anime studio");
    expect(r).toEqual({ status: "error", items: [], reason: "HTTP 429" });
    expect(JSON.stringify(r)).not.toContain("fake-key-123");
  });

  it("maps API items and handles empty/no-result and network failures", async () => {
    process.env.GOOGLE_CUSTOM_SEARCH_API_KEY = "k";
    process.env.GOOGLE_CUSTOM_SEARCH_CX = "c";
    globalThis.fetch = (async () => new Response(JSON.stringify({
      items: [{ title: "Frieren - MyAnimeList", snippet: "Studios: Madhouse.", link: "https://myanimelist.net/anime/52991" },
              { title: "bad", snippet: "", link: "javascript:alert(1)" }],
    }), { status: 200 })) as any;
    const p = new GoogleCustomSearchProvider();
    expect(await p.search("x")).toEqual({ status: "ok", items: [
      { title: "Frieren - MyAnimeList", snippet: "Studios: Madhouse.", link: "https://myanimelist.net/anime/52991", displayLink: undefined },
    ] });
    globalThis.fetch = (async () => new Response(JSON.stringify({ searchInformation: {} }), { status: 200 })) as any;
    expect((await p.search("x")).status).toBe("no_result");
    globalThis.fetch = (async () => { throw new Error("down"); }) as any;
    expect(await p.search("x")).toEqual({ status: "error", items: [], reason: "network error" });
  });
});

describe("conservative research parsing", () => {
  const T = "Sousou no Frieren";

  it("builds specific quoted anime/film queries, never from free context", () => {
    expect(buildResearchQueries(T)).toEqual([
      "\"Sousou no Frieren\" anime studio aired genres",
      "\"Sousou no Frieren\" anime site:myanimelist.net",
      "\"Sousou no Frieren\" film animation studio release date",
    ]);
    expect(buildResearchQueries("Perfect Blue", "film")[0]).toBe("\"Perfect Blue\" film animation studio release date");
    expect(buildResearchQueries(" ")).toEqual([]);
  });

  it("extracts labelled values with low confidence and source URL", () => {
    const c = parseResearchItems(T, [
      { title: "Sousou no Frieren (Frieren: Beyond Journey's End) - MyAnimeList.net",
        snippet: "Type: TV. Episodes: 28. Status: Finished Airing. Aired: Sep 29, 2023 to Mar 22, 2024. Studios: Madhouse. Genres: Adventure, Drama, Fantasy.",
        link: "https://myanimelist.net/anime/52991" },
    ])!;
    expect(c.facts.studio).toEqual({ value: "Madhouse", source: "google_search", sourceUrl: "https://myanimelist.net/anime/52991", confidence: 0.5 });
    expect(c.facts.release?.value).toBe("2023-09-29");
    expect(c.facts.genreStatus?.value).toBe("Adventure, Drama, Fantasy / Finished Airing");
    for (const f of [c.facts.studio, c.facts.release, c.facts.genreStatus]) {
      expect(f!.confidence).toBeLessThan(MIN_FACT_CONFIDENCE);
      expect(usableFact(f)).toBeUndefined();
    }
    expect(c.facts.title).toBeUndefined();
    expect(c.facts.copyright).toBeUndefined();
  });

  it("does not fill fields without enough evidence", () => {
    // Title of the result doesn't contain the work -> ignored.
    expect(parseResearchItems(T, [{ title: "Top 10 anime of 2023", snippet: "Studios: Madhouse.", link: "https://x.test/a" }])).toBeNull();
    // Mentions but no labelled value -> nothing extracted.
    expect(parseResearchItems(T, [{ title: "Sousou no Frieren review", snippet: "An anime everyone loves.", link: "https://x.test/b" }])).toBeNull();
    // Placeholder-ish studio is rejected.
    expect(parseResearchItems(T, [{ title: "Sousou no Frieren anime", snippet: "Studios: None found, add some.", link: "https://x.test/c" }])).toBeNull();
  });

  it("drops a field when sources disagree, and bumps confidence when they agree", () => {
    const c = parseResearchItems(T, [
      { title: "Sousou no Frieren anime", snippet: "Studios: Madhouse. Aired: Sep 29, 2023", link: "https://a.test/1" },
      { title: "Sousou no Frieren TV series", snippet: "Studios: Studio Ghibli. Aired: 2023-09-29", link: "https://b.test/2" },
    ])!;
    expect(c.facts.studio).toBeUndefined();
    expect(c.conflicts).toEqual(["studio"]);
    expect(c.facts.release).toMatchObject({ value: "2023-09-29", confidence: 0.6 });
  });

  it("walks tiers: skips a lower tier that contradicts an earlier one, takes the tier that agrees", async () => {
    const search = new MockSearch([
      [{ title: "Sousou no Frieren - MyAnimeList.net", snippet: "Studios: Madhouse.", link: "https://myanimelist.test/52991" }],
      [{ title: "Sousou no Frieren - Anime News Network", snippet: "Studio: Zero-G.", link: "https://ann.test/frieren" }],
      [{ title: "Sousou no Frieren - MyAnimeList.net", snippet: "Studios: Madhouse.", link: "https://myanimelist.test/52991" }],
    ]);
    const r = await researchMetadata(search, T);
    expect(r.status).toBe("found");
    expect(search.queries.length).toBe(2);
    // tier 1 was dropped because tier 2 contradicted it; tier 2's read is the one taken
    expect(r.candidate?.facts.studio?.value).toBe("Zero-G");
  });
  it("returns no_result safely after all tiers miss", async () => {
    const search = new MockSearch([]);
    const r = await researchMetadata(search, T);
    expect(r.status).toBe("no_result");
    expect(r.candidate).toBeUndefined();
    expect(search.queries.length).toBe(3);
  });
});

describe("engine uses Google research only after KB/Jikan miss", () => {
  it("fills empty fields from research as unverified, keeps verified facts, records provenance", async () => {
    const calls = mockNetwork(AI_OUTPUT_UNKNOWN);
    const search = new MockSearch([[{
      title: "Dandelion Hours (TV) - MyAnimeList.net",
      snippet: "Status: Not yet aired. Studios: Bind. Genres: Fantasy, Slice of Life.",
      link: "https://myanimelist.net/anime/99999",
    }]]);
    metadataResolver.setWebSearchProvider(search);
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION,
      context: "Trailer Dandelion Hours", useAI: true, aiConfig: AI, fallbackTitle: "Dandelion Hours",
      verifiedFacts: { release: { value: "2027-01-10", source: "manual", confidence: 1 } },
    });
    expect(calls.some((u) => u.startsWith("https://api.jikan.moe/"))).toBe(true);
    expect(search.queries[0]).toBe("\"Dandelion Hours\" anime studio aired genres");
    expect(r.caption.metadata.studio).toBe("Bind");
    expect(r.caption.metadata.genreStatus).toBe("Fantasy, Slice Of Life / Not Yet Aired");
    expect(r.caption.metadata.release).toBe("2027-01-10");
    expect(r.provenance.studio).toMatchObject({ status: "research_unverified", source: "google_search", sourceUrl: "https://myanimelist.net/anime/99999" });
    expect(r.provenance.release.status).toBe("verified");
    expect(r.facts.studio).toBeUndefined(); // research never becomes a verified fact
    expect(r.researchFacts?.studio?.value).toBe("Bind");
    expect(r.research?.status).toBe("found");
    expect(r.warnings.map((w) => w.code)).toContain("studio_research_unverified");
    expect(r.caption.copyright).toEqual([]);
  });

  it("does not research non-work subjects", async () => {
    mockNetwork();
    const search = new MockSearch([]);
    metadataResolver.setWebSearchProvider(search);
    const r = await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION,
      context: "Seiyuu Kana Hanazawa umumkan konser.", useAI: false, fallbackTitle: "Kana Hanazawa",
      verifiedFacts: { entityType: "person" },
    });
    expect(search.queries).toEqual([]);
    expect(r.caption.copyright).toEqual([]);
  });
});
