import { afterEach, describe, expect, test } from "bun:test";
import { captionEngine } from "../packages/caption-engine/src";
import { missingNumbers, numbersInPost, parseResearchPlan, researchKey } from "../packages/caption-engine/src/research-plan";

/**
 * A caption's facts. The search used to ask the post's own first sentence ("It's such a short
 * scene, but remains one of the most accurate …"), 138 of 185 times, and a quarter of the dates
 * and numbers in the post never reached the first caption.
 */
describe("the plan of what to look up", () => {
  test("up to three short queries, each once, without quotes, tags or links", () => {
    expect(parseResearchPlan('```json\n{"subjek":"Sekiro: No Defeat","kueri":["Sekiro: No Defeat final trailer","\\"Sekiro No Defeat\\" director studio #anime","sekiro: no defeat FINAL trailer","Sekiro cast https://x.com/a","kelima"]}\n```'))
      .toEqual({ subject: "Sekiro: No Defeat", queries: ["Sekiro: No Defeat final trailer", "Sekiro No Defeat director studio", "Sekiro cast"] });
  });

  test("nothing usable is no plan", () => {
    for (const raw of ["", "maaf", '{"kueri":[]}', '{"subjek":"A","kueri":["a"," "]}', '{"kueri":"satu"}', null]) expect(parseResearchPlan(raw as any)).toBeNull();
  });
});

describe("numbers a caption should not lose", () => {
  const post = "\"Lord of Mysteries\" Season 2 Part One NEW TRAILER\nRelease Date: January 16, 2027\nPart One will have a total of 14 episodes https://t.co/abc123 @user99 #anime2026 0:35";

  test("the dates and counts of the post, not its links, accounts, tags or clip times", () => {
    expect(numbersInPost(post)).toEqual(["2", "16", "2027", "14"]);
    expect(numbersInPost("体験版が2027年1月7日にSteamで配信決定")).toEqual(["2027", "7"]);
    expect(numbersInPost("Tanpa angka")).toEqual([]);
  });

  test("the ones an option leaves out; a number inside another is not it, a spelled month is", () => {
    expect(missingNumbers(post, "Season 2 tayang 16 Januari 2027.")).toEqual(["14"]);
    expect(missingNumbers(post, "Musim 2 tayang 16 Januari 2027 dengan 140 menit.")).toEqual(["14"]);
    expect(missingNumbers("配信は2027年1月7日", "Rilis 7 Januari 2027")).toEqual([]);
    expect(missingNumbers("It takes 1,000,000 yen", "Hadiahnya 1.000.000 yen")).toEqual([]);
  });
});

test("the same material is looked up once: what was typed and the post, not their order of spaces", () => {
  const post = { sourceText: "Trailer  baru\nSekiro", context: "Trailer baru Sekiro" };
  expect(researchKey(post)).toBe(researchKey({ sourceText: "Trailer baru Sekiro", context: "" }));
  expect(researchKey(post)).not.toBe(researchKey({ ...post, context: "fokus ke sutradaranya" }));
});

describe("three options from a planned search", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  const AI = { apiBase: "https://ai.test/v1", apiKey: "k", model: "m", searchApiKey: "tvly-test" };
  const reply = ["=== PILIHAN 1: A ===\n## Judul A\n\nPembuka A.\n\nIsi A.", "=== PILIHAN 2: B ===\n## Judul B\n\nPembuka B.\n\nIsi B."].join("\n\n");
  /** The chat calls' prompts and the searches, with a plan (or a refusal of one). */
  const run = async (plan: string | null, input: Record<string, unknown>) => {
    const prompts: string[] = [], searches: string[] = [];
    globalThis.fetch = (async (request: any, init?: any) => {
      const url = String(request instanceof Request ? request.url : request), body = init?.body ? JSON.parse(String(init.body)) : {};
      if (url.includes("tavily")) {
        searches.push(body.query);
        return new Response(JSON.stringify({ results: [{ title: `Hasil ${body.query}`, url: `https://berita.test/${searches.length}`, content: `Isi untuk ${body.query}.` }] }), { status: 200 });
      }
      if (url.endsWith("/chat/completions")) {
        const prompt = body.messages.at(-1).content as string; prompts.push(prompt);
        const planning = prompt.includes("kata kunci pencarian");
        if (planning && plan === null) return new Response("{}", { status: 500 });
        return new Response(JSON.stringify({ choices: [{ message: { content: planning ? plan : reply } }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: [], results: [] }), { status: 200 });
    }) as typeof fetch;
    const report = await captionEngine.generateVariants({ useAI: true, aiConfig: AI, ...input } as any, { count: 2 });
    return { report, prompts, searches };
  };

  test("asks the planned queries together and gives every result to the writer", async () => {
    const { report, prompts, searches } = await run('{"subjek":"Sekiro: No Defeat","kueri":["Sekiro No Defeat trailer","Sekiro No Defeat director"]}', { context: "satu: ending yang bikin merinding, tayang 6 Januari" });
    expect(searches).toEqual(["Sekiro No Defeat trailer", "Sekiro No Defeat director"]);
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain("Isi untuk Sekiro No Defeat trailer.");
    expect(prompts[1]).toContain("Isi untuk Sekiro No Defeat director.");
    expect(prompts[1]).toContain("Angka dan tanggal dari post yang harus ikut: 6");
    expect(report.webGrounding?.queries).toEqual(searches);
  });

  test("a second run on the same post does not search again", async () => {
    const plan = '{"subjek":"Karya Dua","kueri":["Karya Dua kabar","Karya Dua studio"]}';
    await run(plan, { context: "dua: kabar karya dua" });
    const again = await run(plan, { context: "", sourceText: "dua: kabar  karya dua" });
    expect([again.searches, again.prompts.length]).toEqual([[], 1]);
    expect(again.prompts[0]).toContain("Isi untuk Karya Dua studio.");
  });

  test("without a plan the search is what it was: the post's own words", async () => {
    const { prompts, searches } = await run(null, { context: "tiga: kabar yang tidak bisa direncanakan" });
    expect(searches).toEqual(["tiga: kabar yang tidak bisa direncanakan"]);
    expect(prompts).toHaveLength(2);
  });

  test("a post whose subject the model cannot name is looked up in its own words too", async () => {
    const { searches } = await run('{"subjek":"","kueri":["viral depression scene anime"]}', { context: "empat: such a short scene" });
    expect(searches).toEqual(["viral depression scene anime", "empat: such a short scene"]);
  });

  test("with the search switched off nothing is planned", async () => {
    const { prompts, searches } = await run("{}", { context: "lima: tanpa pencarian", aiConfig: { ...AI, webSearch: false } });
    expect([searches, prompts.length]).toEqual([[], 1]);
  });
});
