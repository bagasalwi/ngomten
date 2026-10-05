import { describe, expect, it } from "bun:test";
import {
  normalizeTitle,
  isPlaceholder,
  usableFact,
  isGrounded,
  mergeFacts,
  factsFromMetadataRows,
  scoreTitleMatch,
  pickJikanCandidate,
  formatFactsForPrompt,
  parseManualFacts,
  validateCaptionFactsRaw,
  MIN_FACT_CONFIDENCE,
} from "../packages/caption-engine/src/facts";
import {
  metadataResolver,
} from "../packages/caption-engine/src";

describe("normalizeTitle", () => {
  it("lowercases, strips punctuation and collapses spaces", () => {
    expect(normalizeTitle("  Frieren: Beyond Journey's End ")).toBe("frieren beyond journeys end");
    expect(normalizeTitle("ＳＰＹ×ＦＡＭＩＬＹ")).toBe("spy family");
  });
});

describe("isPlaceholder / usableFact", () => {
  it("rejects fabricated placeholders and low confidence", () => {
    for (const v of ["Official Production", "Official Studio", "Arsip Mokultur", "Unknown Studio",
                     "Unknown Date", "Karya Kultur", "Kultur Pop / Feature", "Feature / Pop Culture",
                     "© Official Production Committee", "TBA", ""]) {
      expect(isPlaceholder(v)).toBe(true);
    }
    expect(isPlaceholder("Madhouse")).toBe(false);
    expect(usableFact({ value: "Madhouse", source: "jikan", confidence: 0.8 })).toBeUndefined();
    expect(usableFact({ value: "Madhouse", source: "manual", confidence: 1 })).toBe("Madhouse");
  });
});

describe("isGrounded", () => {
  it("grounds values only when every part appears in source", () => {
    const src = "Studio MAPPA umumkan Chainsaw Man season 2 tayang 2027.";
    expect(isGrounded("MAPPA", src)).toBe(true);
    expect(isGrounded("Chainsaw Man", src)).toBe(true);
    expect(isGrounded("Action / Dark Fantasy", src)).toBe(false);
    expect(isGrounded("Madhouse", src)).toBe(false);
    expect(isGrounded("2027", src)).toBe(true);
  });
});

describe("mergeFacts", () => {
  it("prioritizes earlier layers and skips low-confidence facts", () => {
    const manual = { studio: { value: "A", source: "manual" as const, confidence: 1 } };
    const jikan = {
      studio: { value: "B", source: "jikan" as const, confidence: 0.95 },
      release: { value: "2020", source: "jikan" as const, confidence: 0.95 },
    };
    const merged = mergeFacts(manual, jikan);
    expect(merged.studio?.value).toBe("A");
    expect(merged.release?.value).toBe("2020");
  });

  it("takes entityType from the first layer that provides it", () => {
    const merged = mergeFacts({ entityType: "person" }, { entityType: "anime" });
    expect(merged.entityType).toBe("person");
  });

  it("skips facts below MIN_FACT_CONFIDENCE so later layers can fill the field", () => {
    const low = { studio: { value: "Low", source: "jikan" as const, confidence: 0.5 } };
    const high = { studio: { value: "High", source: "manual" as const, confidence: 1 } };
    expect(mergeFacts(low, high).studio?.value).toBe("High");
  });
});

describe("factsFromMetadataRows", () => {
  it("ignores low-confidence placeholder rows", () => {
    const facts = factsFromMetadataRows([
      { key: "studio", value: "Official Production", confidence: 0.6 },
    ]);
    expect(facts.studio).toBeUndefined();
  });

  it("ignores unverified non-manual rows below MIN_FACT_CONFIDENCE", () => {
    const facts = factsFromMetadataRows([
      { key: "studio", value: "Madhouse", confidence: 0.85, verifiedAt: null },
    ]);
    expect(facts.studio).toBeUndefined();
  });

  it("accepts a verifiedAt row and bumps confidence to 1", () => {
    const facts = factsFromMetadataRows([
      { key: "studio", value: "Madhouse", confidence: 0.5, verifiedAt: new Date() },
    ]);
    expect(facts.studio?.value).toBe("Madhouse");
    expect(facts.studio?.confidence).toBe(1);
  });

  it("splits copyright on ' | ' and newlines", () => {
    const facts = factsFromMetadataRows([
      { key: "copyright", value: "© A | © B\n© C", confidence: 1, verifiedAt: new Date() },
    ]);
    expect(facts.copyright?.map((c) => c.value)).toEqual(["© A", "© B", "© C"]);
  });

  it("prefers the newest row for the same key", () => {
    const facts = factsFromMetadataRows([
      { key: "studio", value: "Old", confidence: 1, verifiedAt: new Date(), createdAt: "2020-01-01" },
      { key: "studio", value: "New", confidence: 1, verifiedAt: new Date(), createdAt: "2025-01-01" },
    ]);
    expect(facts.studio?.value).toBe("New");
  });

  it("only accepts entity_type values that are valid EntityType", () => {
    const facts = factsFromMetadataRows([
      { key: "entity_type", value: "not-a-type", confidence: 1, verifiedAt: new Date() },
    ]);
    expect(facts.entityType).toBeUndefined();
    const facts2 = factsFromMetadataRows([
      { key: "entity_type", value: "person", confidence: 1, verifiedAt: new Date() },
    ]);
    expect(facts2.entityType).toBe("person");
  });
});

const JIKAN_ITEMS = [
  { title: "Sousou no Frieren", title_english: "Frieren: Beyond Journey's End", titles: [], studios: [{ name: "Madhouse" }],
    genres: [{ name: "Adventure" }, { name: "Drama" }, { name: "Fantasy" }], status: "Finished Airing",
    aired: { from: "2023-09-29T00:00:00+00:00" }, url: "https://myanimelist.net/anime/52991" },
  { title: "Frieren: Mini Anime", titles: [], studios: [], genres: [], status: "Finished Airing", aired: {} },
];

describe("pickJikanCandidate", () => {
  it("matches english/romaji titles exactly", () => {
    const c = pickJikanCandidate("Frieren: Beyond Journey's End", JIKAN_ITEMS)!;
    expect(c.facts.title!.value).toBe("Sousou no Frieren");
    expect(c.facts.studio!.value).toBe("Madhouse");
    expect(c.facts.copyright).toBeUndefined();
    expect(c.score).toBe(1);
  });
  it("rejects weak fuzzy matches", () => {
    expect(pickJikanCandidate("Kabar terbaru seiyuu Kana Hanazawa", JIKAN_ITEMS)).toBeNull();
  });
});

describe("formatFactsForPrompt", () => {
  it("includes VERIFIED FACTS header and TBA for empty fields", () => {
    const prompt = formatFactsForPrompt({
      title: { value: "Perfect Blue", source: "manual", confidence: 1 },
    });
    expect(prompt).toContain("VERIFIED FACTS");
    expect(prompt).toContain("Anime/Film: Perfect Blue");
    expect(prompt).toContain("Studio: TBA");
  });
  it("shows entity type and TBA fields when there are no facts at all", () => {
    const prompt = formatFactsForPrompt({ entityType: "person" });
    expect(prompt).toContain("Entity type: person");
    expect(prompt).toContain("Anime/Film: TBA");
    expect(prompt).toContain("Copyright: TBA");
    expect(prompt).toContain("Jangan mengarang");
  });
});

describe("parseManualFacts", () => {
  it("accepts valid manual input", () => {
    const facts = parseManualFacts({
      entityType: "anime", title: "Frieren", studio: "Madhouse",
      genreStatus: "Fantasy", release: "2023-09-29", copyright: ["© A", "© B"],
    });
    expect(facts.entityType).toBe("anime");
    expect(facts.title?.value).toBe("Frieren");
    expect(facts.title?.source).toBe("manual");
    expect(facts.title?.confidence).toBe(1);
    expect(facts.copyright?.map((c) => c.value)).toEqual(["© A", "© B"]);
  });

  it("rejects malicious/malformed input without throwing", () => {
    expect(parseManualFacts(null)).toEqual({});
    expect(parseManualFacts("string")).toEqual({});
    expect(parseManualFacts(42)).toEqual({});
    const facts = parseManualFacts({
      entityType: "not-valid",
      title: { nested: "object" },
      studio: ["array", "not", "string"],
      release: 12345,
      copyright: "not-an-array",
    });
    expect(facts).toEqual({});
  });

  it("truncates oversized strings and arrays", () => {
    const longTitle = "x".repeat(500);
    const bigCopyrightArray = Array.from({ length: 100 }, (_, i) => `© item ${i}`);
    const facts = parseManualFacts({ title: longTitle, copyright: bigCopyrightArray });
    expect(facts.title?.value.length).toBe(200);
    expect(facts.copyright?.length).toBe(5);
  });

  it("ignores empty strings", () => {
    const facts = parseManualFacts({ title: "   ", studio: "" });
    expect(facts.title).toBeUndefined();
    expect(facts.studio).toBeUndefined();
  });
});

describe("validateCaptionFactsRaw", () => {
  it("flags placeholder metadata values as warnings", () => {
    const warnings = validateCaptionFactsRaw(
      { studio: "Official Production", release: "Arsip Mokultur", title: "Perfect Blue" },
      ["© Official Production Committee"],
    );
    expect(warnings.some((w) => w.field === "studio" && w.code === "placeholder_metadata")).toBe(true);
    expect(warnings.some((w) => w.field === "release" && w.code === "placeholder_metadata")).toBe(true);
    expect(warnings.some((w) => w.field === "copyright" && w.code === "placeholder_metadata")).toBe(true);
    expect(warnings.some((w) => w.field === "title")).toBe(false);
  });

  it("does not flag TBA", () => {
    const warnings = validateCaptionFactsRaw({ studio: "TBA" }, []);
    expect(warnings).toEqual([]);
  });
});

describe("MetadataResolver KB word boundaries", () => {
  it("does not match 'eva' inside other words", async () => {
    globalThis.fetch = (async () => { throw new Error("no network"); }) as any;
    try {
      expect(await metadataResolver.resolveFacts("Medieval fantasy evaluasi")).toBeNull();
      expect((await metadataResolver.resolveFacts("Evangelion 3.0+1.0"))?.title?.value).toBe("Neon Genesis Evangelion");
      expect((await metadataResolver.resolveFacts("EVA"))?.studio?.value).toBe("Gainax / Tatsunoko Production");
    } finally {
      // @ts-expect-error cleanup
      delete globalThis.fetch;
    }
  });
});

describe("MetadataResolver.resolveFacts with injectable fetch", () => {
  const originalFetch = globalThis.fetch;

  it("queries Jikan with limit=5 and returns scored facts", async () => {
    let capturedUrl = "";
    globalThis.fetch = (async (input: any) => {
      capturedUrl = String(input instanceof Request ? input.url : input);
      return new Response(JSON.stringify({ data: JIKAN_ITEMS }), { status: 200 });
    }) as any;
    try {
      const facts = await metadataResolver.resolveFacts("Frieren: Beyond Journey's End");
      expect(facts?.studio?.value).toBe("Madhouse");
      expect(capturedUrl).toContain("limit=5");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("returns null when nothing matches", async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ data: [] }), { status: 200 })) as any;
    try {
      expect(await metadataResolver.resolveFacts("judul acak tak dikenal yang pasti tidak ada")).toBeNull();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("returns null on fetch throw or HTTP 429", async () => {
    globalThis.fetch = (async () => { throw new Error("network down"); }) as any;
    try {
      expect(await metadataResolver.resolveFacts("some unresolvable title query")).toBeNull();
    } finally {
      globalThis.fetch = originalFetch;
    }
    globalThis.fetch = (async () => new Response("rate limited", { status: 429 })) as any;
    try {
      expect(await metadataResolver.resolveFacts("some unresolvable title query")).toBeNull();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("returns null for empty or overly long queries without fetching", async () => {
    let fetchCalled = false;
    globalThis.fetch = (async () => { fetchCalled = true; return new Response("{}", { status: 200 }); }) as any;
    try {
      expect(await metadataResolver.resolveFacts("")).toBeNull();
      expect(fetchCalled).toBe(false);
      expect(await metadataResolver.resolveFacts("x".repeat(121))).toBeNull();
      expect(fetchCalled).toBe(false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("MetadataResolver.resolve legacy shape", () => {
  const originalFetch = globalThis.fetch;

  it("returns null on miss instead of fabricated fallback", async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ data: [] }), { status: 200 })) as any;
    try {
      expect(await metadataResolver.resolve("judul acak tak dikenal yang pasti tidak ada")).toBeNull();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("keeps the legacy shape for KB hits, plus provenance for persisted metadata rows", async () => {
    globalThis.fetch = (async () => { throw new Error("no network"); }) as any;
    try {
      const res = await metadataResolver.resolve("Perfect Blue");
      expect(res).toEqual({
        title: "Perfect Blue",
        studio: "Madhouse",
        genreStatus: "Psychological Thriller / Classic Film",
        release: "1997-02-28",
        copyright: [
          "© 1997 Satoshi Kon / Madhouse / Rex Entertainment",
          "© Yoshikazu Takeuchi / Tokuma Shoten",
        ],
        confidence: 0.99,
        source: "knowledge_base",
        sourceUrl: undefined,
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
