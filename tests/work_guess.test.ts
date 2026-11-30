import { afterEach, describe, expect, it } from "bun:test";
import { buildWorkGuessMessages, guessWork, parseWorkGuess, workGuessMaterialText } from "../apps/web/src/lib/server/work-guess";
import { captionEngine, findKnowledgeBaseEntry, metadataResolver, NullSearchProvider } from "../packages/caption-engine/src/index";
import { MOKULTUR_CAPTION } from "./helpers/mokultur-caption";

const MATERIAL = { title: "Kenapa Adegan Ini Masih Terasa Kejam?", sourceText: "This scene from 3.0+1.0💔", account: "EvangelionShots", caption: { headline: "Kenapa Adegan Ini dari Evangelion 3.0+1.0 Masih Terasa Kejam?", hashtags: ["#evangelion", "#evangelion3010"] } };
const FILM = { title: "Shin Evangelion Movie:||", studio: "Khara", release: "2021-03-08", url: "https://myanimelist.net/anime/3786", source: "MyAnimeList" };

describe("Cari karyanya: the work as a suggestion for Identitas karya", () => {
  it("reads the title and kind, and nothing from a reply that names no work", () => {
    expect(parseWorkGuess('Tentu: {"judul":"Evangelion: 3.0+1.0 Thrice Upon a Time","jenis":"film"}')).toEqual({ title: "Evangelion: 3.0+1.0 Thrice Upon a Time", entityType: "film" });
    expect(parseWorkGuess('{"judul":"Frieren","jenis":"kartun"}')).toEqual({ title: "Frieren", entityType: "anime" });
    expect(parseWorkGuess('{"judul":null}')).toBeNull();
    expect(parseWorkGuess('{"judul":"Tidak diketahui","jenis":"general"}')).toBeNull();
    expect(parseWorkGuess("maaf")).toBeNull();
    expect(parseWorkGuess(null)).toBeNull();
  });

  it("asks from the content's own material: the post, its account, the caption's headline and hashtags", () => {
    const text = workGuessMaterialText(MATERIAL);
    expect(text).toContain("Akun sumber: @EvangelionShots");
    expect(text).toContain("This scene from 3.0+1.0");
    expect(text).toContain("#evangelion3010");
    const [system, user] = buildWorkGuessMessages(text);
    expect(system.content).toContain("jawab null");
    expect(user.content).toContain("bukan nama franchise-nya saja");
  });

  it("gives the guess with what the lookup confirmed, and looks up only anime and film", async () => {
    const asked: string[] = [];
    const lookup = async (title: string) => { asked.push(title); return FILM; };
    const film = await guessWork(MATERIAL, async () => '{"judul":"Evangelion: 3.0+1.0 Thrice Upon a Time","jenis":"film"}', lookup);
    expect(film).toEqual({ guess: { title: "Evangelion: 3.0+1.0 Thrice Upon a Time", entityType: "film", confirmed: FILM } });
    const game = await guessWork(MATERIAL, async () => '{"judul":"Monster Hunter Wilds","jenis":"game"}', lookup);
    expect(game.guess).toEqual({ title: "Monster Hunter Wilds", entityType: "game", confirmed: null });
    expect(asked).toEqual(["Evangelion: 3.0+1.0 Thrice Upon a Time"]);
  });

  it("stays a suggestion when the lookup fails, and says why when there is nothing to offer", async () => {
    const unreachable = await guessWork(MATERIAL, async () => '{"judul":"Frieren","jenis":"anime"}', async () => { throw new Error("timeout"); });
    expect(unreachable.guess).toEqual({ title: "Frieren", entityType: "anime", confirmed: null });
    expect((await guessWork({}, async () => "{}", async () => null)).message).toContain("Belum ada bahan");
    expect((await guessWork(MATERIAL, null, async () => null)).message).toContain("AI belum diatur");
    expect((await guessWork(MATERIAL, async () => '{"judul":null}', async () => FILM))).toEqual({ guess: null, message: expect.stringContaining("tidak mengenali") });
    expect((await guessWork(MATERIAL, async () => null, async () => FILM)).guess).toBeNull();
  });
});

describe("a typed title that names another entry of a known franchise", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });

  it("strict lookup: the alias answers only when it is the whole title", () => {
    expect(findKnowledgeBaseEntry("Evangelion", { strict: true })?.facts.title?.value).toBe("Neon Genesis Evangelion");
    expect(findKnowledgeBaseEntry("Neon Genesis Evangelion", { strict: true })?.facts.release?.value).toBe("1995-10-04");
    expect(findKnowledgeBaseEntry("anime EVA", { strict: true })?.facts.title?.value).toBe("Neon Genesis Evangelion");
    expect(findKnowledgeBaseEntry("Perfect Blue film", { strict: true })?.facts.studio?.value).toBe("Madhouse");
    expect(findKnowledgeBaseEntry("Evangelion: 3.0+1.0 Thrice Upon a Time", { strict: true })).toBeUndefined();
    expect(findKnowledgeBaseEntry("Evangelion 3.0+1.0", { strict: true })).toBeUndefined();
    expect(findKnowledgeBaseEntry("Cowboy Bebop: Knockin' on Heaven's Door", { strict: true })).toBeUndefined();
    // Free text and loose lookups are as before.
    expect(findKnowledgeBaseEntry("Evangelion 3.0+1.0")?.facts.title?.value).toBe("Neon Genesis Evangelion");
  });

  it("strict resolveFacts asks MyAnimeList for the film instead of answering with the 1995 series", async () => {
    const asked: string[] = [];
    globalThis.fetch = (async (input: any) => {
      asked.push(String(input));
      return new Response(JSON.stringify({ data: [{ mal_id: 3786, url: "https://myanimelist.net/anime/3786", title: "Shin Evangelion Movie:||", title_english: "Evangelion: 3.0+1.0 Thrice Upon a Time", type: "Movie", status: "Finished Airing", aired: { from: "2021-03-08T00:00:00+00:00" }, studios: [{ name: "Khara" }], genres: [{ name: "Action" }, { name: "Sci-Fi" }] }] }), { status: 200 });
    }) as any;
    const facts = await metadataResolver.resolveFacts("Evangelion: 3.0+1.0 Thrice Upon a Time", { strict: true });
    expect(asked.length).toBe(1);
    expect(asked[0]).toContain("api.jikan.moe");
    expect(facts?.studio?.value).toBe("Khara");
    expect(facts?.release?.value).toBe("2021-03-08");
    expect(facts?.entityType).toBe("film");
  });
});

describe("Identitas karya naming another entry of a known franchise: the caption's data", () => {
  const realFetch = globalThis.fetch;
  const realProvider = metadataResolver.webSearch;
  afterEach(() => {
    globalThis.fetch = realFetch;
    metadataResolver.setWebSearchProvider(realProvider);
  });

  const AI = { apiBase: "https://ai.test/v1", apiKey: "test-key", model: "m" };
  const TITLE = "Evangelion: 3.0+1.0 Thrice Upon a Time";
  const CAPTION = ["## Adegan Evangelion 3.0+1.0 yang Masih Terasa Kejam", "Adegan ini dari Evangelion 3.0+1.0.", "Kamu ingat adegannya?", "#evangelion #evangelion3010"].join("\n\n");
  /** The AI writes CAPTION; MyAnimeList answers `jikan`. */
  function mockNetwork(jikan: unknown[]) {
    globalThis.fetch = (async (input: any) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.startsWith("https://api.jikan.moe/")) return new Response(JSON.stringify({ data: jikan }), { status: 200 });
      if (url.endsWith("/chat/completions")) return new Response(JSON.stringify({ choices: [{ message: { content: CAPTION } }] }), { status: 200 });
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;
    metadataResolver.setWebSearchProvider(new NullSearchProvider());
  }
  const generate = () => captionEngine.generateDetailed({
    ...MOKULTUR_CAPTION, context: "This scene from Evangelion 3.0+1.0", titleHint: TITLE, fallbackTitle: "Kenapa Adegan Ini dari Evangelion 3.0+1.0 Masih Terasa Kejam?", useAI: true, aiConfig: AI,
  });

  it("MyAnimeList does not know it: the 1995 series' studio and date are not written", async () => {
    mockNetwork([]);
    const r = await generate();
    expect(r.caption.metadata.title).toBe(TITLE);
    expect(r.caption.renderedCaption).not.toContain("Gainax");
    expect(r.caption.renderedCaption).not.toContain("1995");
  });

  it("MyAnimeList knows it: the film's own studio and date", async () => {
    mockNetwork([{ mal_id: 3786, url: "https://myanimelist.net/anime/3786", title: "Shin Evangelion Movie:||", title_english: TITLE, type: "Movie", status: "Finished Airing", aired: { from: "2021-03-08T00:00:00+00:00" }, studios: [{ name: "Khara" }], genres: [{ name: "Sci-Fi" }] }]);
    const r = await generate();
    expect(r.provenance.studio).toMatchObject({ value: "Khara" });
    expect(r.caption.renderedCaption).not.toContain("Gainax");
  });
});
