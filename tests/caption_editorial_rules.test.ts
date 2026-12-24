import { afterEach, describe, expect, test } from "bun:test";
import {
  captionEngine,
  cleanEditorialViolations,
  copyrightLine,
  defaultEditorialSwitches,
  enforceVerifiedMetadata,
  findEditorialViolations,
  formatEditorialRetryNote,
  formatEditorialRulesForPrompt,
  activeEditorialRules,
  matchFranchiseCopyright,
  normalizeEditorialSwitches,
  normalizeFranchises,
  normalizeStyleRules,
  postDatePattern,
  renderStructuredCaption,
  reviseForEditorialRules,
  rewriteCaptionPart,
  sanitizeStructuredCaption,
  DEFAULT_CONTENT_TYPES,
  EDITORIAL_RULE_IDS,
  type EditorialCheck,
} from "../packages/caption-engine/src";
import { contextFromSourcePost, type SourcePost } from "../packages/shared/src/source-post";
import { bestOfThreeCaption, CLEAN_ONLY_REASON, pickPreferringClean } from "../apps/worker/src/caption-generation";
import { CLEAN_REUPLOAD_CASES, REUPLOAD_CASES, REUPLOAD_POST_AT, rawCaption } from "./fixtures/reupload-captions";

/**
 * Spec 7 Nov 2026 (point 8, "Caption: ruang untuk kebijakan editorial"): captions read like the
 * media's own content. No @akun, "akun X", "unggahan", replies or the post's date (bans per Tipe
 * konten); a violating option is written again, then cleaned; copyright only from a franchise preset
 * or a web result about the work; unknown data lines are left out.
 */

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const ALL: EditorialCheck = { rules: [...EDITORIAL_RULE_IDS], postCreatedAt: REUPLOAD_POST_AT };
const caption = (parts: Partial<Record<"headline" | "hook" | "body" | "engagement", string>> & { release?: string; copyright?: string[] } = {}) =>
  sanitizeStructuredCaption({ headline: "Judul", hook: "Pembuka.", body: "Isi.", engagement: "Setuju?", metadata: { title: "Bleach", release: parts.release ?? "" }, copyright: parts.copyright ?? [], disclaimer: "", hashtags: ["#bleach"], ...parts });

const POST: SourcePost = {
  platform: "x", url: "https://x.com/ImjJarnail/status/1", id: "1", text: "They really animated Rukia and Renji's wedding", createdAt: REUPLOAD_POST_AT,
  author: { handle: "ImjJarnail", name: "Innocent Killer" }, publisher: { handle: "AnimeZoneg6", name: "Anime Zone" }, communityNote: null,
  replies: [{ handle: "ImjJarnail", text: "Yep", byAuthor: true, answers: { handle: "IMPOSTA66", text: "Is this ai?" } }],
};
const AI = { apiBase: "https://ai.test/v1", apiKey: "k", model: "m", webSearch: false };
const REUPLOAD = DEFAULT_CONTENT_TYPES.reupload;

/** A fake AI: answers in order (the last one repeats); records every chat body. */
function fakeAI(replies: string[], extra: (url: string) => Response | null = () => null) {
  const bodies: any[] = [];
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.endsWith("/chat/completions")) {
      bodies.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify({ choices: [{ message: { content: replies[Math.min(bodies.length - 1, replies.length - 1)] } }] }), { status: 200 });
    }
    return extra(url) ?? new Response(JSON.stringify({ data: [], results: [] }), { status: 200 });
  }) as typeof fetch;
  return bodies;
}
const userPrompt = (body: any) => String(body.messages.find((message: any) => message.role === "user").content);

describe("finding what breaks a ban", () => {
  test("@akun, 'akun X', unggahan, replies and the post's date, part by part", () => {
    const found = findEditorialViolations(caption({
      headline: "Akun X @AnimeZoneg6 Bagikan Momen Ini",
      hook: "Video ini diunggah pada 2 November 2026. Adegannya indah.",
      body: "Di kolom balasan, banyak yang menangis.\n\nReplies-nya penuh pujian.",
      engagement: "Setuju dengan balasan warganet?",
      release: "2026-11-02",
      copyright: ["© @AnimeZoneg6"],
    }), ALL);
    const by = (rule: string) => found.filter((item) => item.rule === rule);
    expect(by("handle").map((item) => [item.part, item.match])).toEqual([["headline", "@AnimeZoneg6"], ["copyright", "@AnimeZoneg6"]]);
    expect(by("account").map((item) => item.match)).toEqual(["Akun X"]);
    expect(by("upload").map((item) => [item.part, item.match])).toEqual([["hook", "diunggah"]]);
    expect(by("replies").map((item) => item.part)).toEqual(["body", "body", "engagement"]);
    expect(by("postDate").map((item) => [item.part, item.match])).toEqual([["hook", "2 November 2026"], ["metadata", "2026-11-02"]]);
    expect(found.find((item) => item.part === "hook")!.text).toBe("Video ini diunggah pada 2 November 2026.");
  });

  test("the post's date in every written form, and any date in a sentence about posting", () => {
    const post = postDatePattern(REUPLOAD_POST_AT)!;
    for (const text of ["pada 2 November 2026", "Minggu (2/11)", "2/11/2026", "02-11-2026", "2 Nov", "Nov 2, 2026", "2026-11-02", "2 november"]) expect(text.match(post)?.length).toBeGreaterThan(0);
    for (const text of ["12 November 2026", "2 Oktober 2026", "22/11", "2026-11-20", "pukul 21.10"]) expect(text.match(post)).toBeNull();
    // Without the post's metadata: a date next to "membagikan" / "diposting" is still the post's date.
    const generic: EditorialCheck = { rules: ["postDate"] };
    expect(findEditorialViolations(caption({ hook: "Studio membagikan video ini pada 21 Oktober 2026." }), generic).map((item) => item.match)).toEqual(["21 Oktober 2026"]);
    expect(findEditorialViolations(caption({ hook: "Anime ini tayang pada 21 Oktober 2026." }), generic)).toEqual([]);
    // The post's own date is caught wherever it stands.
    expect(findEditorialViolations(caption({ hook: "Anime ini tayang pada 2 November 2026." }), ALL).map((item) => item.rule)).toEqual(["postDate"]);
  });

  test("no false alarms: our own comment section, e-mail addresses, other dates and words", () => {
    const clean = caption({
      headline: "Masih Ingat Bankai Pertama Ichigo?",
      hook: "Tensa Zangetsu muncul saat Ichigo menyelamatkan Rukia. Kirim pendapatmu ke redaksi@mokultur.com.",
      body: "Momen ini sering dibagikan ulang fans. Anime ini tayang pertama kali pada 5 Oktober 2004. Hangatnya mirip Reply 1988.",
      engagement: "Tulis momen favoritmu di kolom komentar.",
      release: "2004-10-05",
    });
    expect(findEditorialViolations(clean, ALL)).toEqual([]);
  });

  test("switches per Tipe konten: defaults all on, an explicit false turns one off for that type", () => {
    expect(activeEditorialRules(null, "reupload")).toEqual([...EDITORIAL_RULE_IDS]);
    const switches = normalizeEditorialSwitches({ handle: { fan: false }, upload: { news: false, reupload: false, fan: false }, bogus: { news: false } });
    expect(switches.handle).toEqual({ news: true, reupload: true, fan: false });
    expect(activeEditorialRules(switches, "fan")).toEqual(["account", "replies", "postDate"]);
    expect(activeEditorialRules(switches, "reupload")).toEqual(["handle", "account", "replies", "postDate"]);
    // A content without a type: every ban on for any type.
    expect(activeEditorialRules(switches, null)).toEqual(["handle", "account", "replies", "postDate"]);
    expect(normalizeEditorialSwitches(null)).toEqual(defaultEditorialSwitches());
    // Stored with the rest of the caption rules; the examples and bans survive.
    const rules = normalizeStyleRules({ banned: ["klise"], examples: [], editorial: { replies: { news: false } }, franchises: [{ match: "Pokémon, Pokemon", copyright: "Pokémon/Nintendo" }] });
    expect(rules.banned).toEqual(["klise"]);
    expect(rules.editorial.replies.news).toBe(false);
    expect(rules.franchises).toEqual([{ id: expect.any(String), match: ["Pokémon", "Pokemon"], copyright: "© Pokémon/Nintendo" }]);
    expect(normalizeStyleRules(null).franchises).toEqual([]);
  });

  test("the prompt names the bans and the post's date; the retry names what was broken", () => {
    const prompt = formatEditorialRulesForPrompt({ rules: ["handle", "postDate"], postCreatedAt: REUPLOAD_POST_AT });
    expect(prompt).toContain("ATURAN REDAKSI");
    expect(prompt).toContain("tanda @");
    expect(prompt).toContain("Tanggal post sumber: 2 November 2026");
    expect(prompt).not.toContain("unggahan");
    expect(prompt).not.toContain("—");
    expect(formatEditorialRulesForPrompt({ rules: [] })).toBe("");
    const note = formatEditorialRetryNote(findEditorialViolations(caption({ hook: "Akun X @abc mengunggah ini pada 2 November 2026." }), ALL));
    expect(note).toContain("PERBAIKI");
    expect(note).toContain('"@abc"');
    expect(note).toContain('"2 November 2026"');
  });
});

describe("cleaning what still breaks a ban", () => {
  test("sentences out, an empty hook takes the body's first paragraph, data and © lines dropped", () => {
    const { caption: out, removed, unresolved } = cleanEditorialViolations(caption({
      headline: "Akun X @AnimeZoneg6 Bagikan Momen Pernikahan Rukia",
      hook: "Video ini diunggah oleh @ImjJarnail.",
      body: "Rukia dan Renji tumbuh bersama. Di kolom balasan, banyak yang menangis.\n\nAkhir yang manis.",
      release: "2026-11-02",
      copyright: ["© @AnimeZoneg6", "© Tite Kubo/Shueisha"],
    }), ALL);
    expect(out.headline).toBe("Bagikan Momen Pernikahan Rukia");
    expect(out.hook).toBe("Rukia dan Renji tumbuh bersama.");
    expect(out.body).toBe("Akhir yang manis.");
    expect(out.metadata.release).toBe("");
    expect(out.copyright).toEqual(["© Tite Kubo/Shueisha"]);
    expect(out.renderedCaption).toBe(renderStructuredCaption(out));
    expect(unresolved).toEqual([]);
    expect(removed.map((item) => item.part).sort()).toEqual(["body", "copyright", "headline", "hook", "metadata"]);
    expect(findEditorialViolations(out, ALL)).toEqual([]);
  });

  test("a headline that cannot be saved is emptied for the person to write", () => {
    const { caption: out, unresolved } = cleanEditorialViolations(caption({ headline: "Unggahan Viral" }), ALL);
    expect(out.headline).toBe("");
    expect(unresolved.map((item) => item.rule)).toEqual(["upload"]);
    expect(cleanEditorialViolations(caption({ headline: "Unggahan @ImjJarnail Bikin Fans Bleach Nostalgia" }), ALL).caption.headline).toBe("Bikin Fans Bleach Nostalgia");
    expect(cleanEditorialViolations(caption({ headline: "Momen Aizen Dikalahkan, Dibagikan 2 November 2026" }), ALL).caption.headline).toBe("Momen Aizen Dikalahkan");
  });
});

describe("20 reupload captions (spec acceptance)", () => {
  const post = postDatePattern(REUPLOAD_POST_AT)!;
  const input = { context: contextFromSourcePost(POST), sourcePost: POST, contentOrigin: "resmi", typePreset: REUPLOAD, styleRules: normalizeStyleRules(null), fallbackTitle: "Bleach", useAI: true, aiConfig: AI } as any;

  test("never contain @akun, 'unggahan', 'kolom balasan' or the post's date, even when the AI never complies", async () => {
    expect(REUPLOAD_CASES).toHaveLength(20);
    let retried = 0;
    for (const item of REUPLOAD_CASES) {
      const bodies = fakeAI([rawCaption(item)]);
      const report = await captionEngine.generateVariants(input, { count: 1 });
      const [variant] = report.variants;
      const text = [variant.caption.headline, variant.caption.renderedCaption, ...variant.copyrightSuggestions].join("\n");
      expect(text).not.toMatch(/@[A-Za-z0-9_]/);
      expect(text).not.toMatch(/unggah|upload/i);
      expect(text).not.toMatch(/kolom balasan|balasan|repl(?:y|ies)/i);
      expect(text).not.toMatch(/akun\s+(?:x|twitter)\b/i);
      expect(text.match(post)).toBeNull();
      expect(variant.caption.hook.length).toBeGreaterThan(10);
      // An unsourced "© @akun" never reaches the caption (copyright check) nor the suggestions.
      if (!variant.editorial!.initial.length) { expect(bodies).toHaveLength(1); continue; }
      // Written again twice (the violations named), then cleaned; recorded with the option.
      retried += 1;
      expect(bodies).toHaveLength(3);
      expect(userPrompt(bodies[1])).toContain("PERBAIKI");
      expect(variant.editorial).toMatchObject({ retries: 2, clean: false });
      expect(variant.editorial!.removed.length).toBeGreaterThan(0);
      expect(variant.warnings.some((warning) => warning.code === "editorial_removed")).toBe(true);
      expect(report.editorial).toMatchObject({ rules: [...EDITORIAL_RULE_IDS], rounds: 2 });
    }
    expect(retried).toBe(19);
  });

  test("captions that keep to the bans pass untouched, with one AI call", async () => {
    for (const item of CLEAN_REUPLOAD_CASES) {
      const bodies = fakeAI([rawCaption(item)]);
      const [variant] = (await captionEngine.generateVariants(input, { count: 1 })).variants;
      expect(bodies).toHaveLength(1);
      expect([variant.caption.hook, variant.caption.body, variant.caption.engagement]).toEqual([item.hook, item.body, item.engagement]);
      expect(variant.editorial).toEqual({ retries: 0, initial: [], removed: [], unresolved: [], clean: true });
    }
  });
});

describe("regeneration", () => {
  const three = (second: string) => [
    "=== PILIHAN 1: Langsung ke inti ===", rawCaption(CLEAN_REUPLOAD_CASES[0]),
    "=== PILIHAN 2: Cerita & suasana ===", second,
    "=== PILIHAN 3: Pemantik diskusi ===", rawCaption(CLEAN_REUPLOAD_CASES[2]),
  ].join("\n\n");

  test("a fake AI that breaks a ban first and then complies: only that option is written again", async () => {
    let searches = 0;
    // The first call plans the search (research-plan.ts).
    const bodies = fakeAI(['{"subjek":"Bleach","kueri":["Bleach Rukia Renji wedding episode"]}', three(rawCaption(REUPLOAD_CASES[0])), rawCaption(CLEAN_REUPLOAD_CASES[1])], (url) => {
      if (url.startsWith("https://api.tavily.com/")) { searches += 1; return new Response(JSON.stringify({ results: [] }), { status: 200 }); }
      return null;
    });
    const report = await captionEngine.generateVariants({
      context: contextFromSourcePost(POST), sourcePost: POST, typePreset: REUPLOAD, styleRules: normalizeStyleRules(null), useAI: true,
      aiConfig: { ...AI, webSearch: true, searchApiKey: "tvly-test" },
    } as any, { count: 3 });
    expect(bodies).toHaveLength(3);
    // The search ran once; the retry reuses it.
    expect(searches).toBe(1);
    const retry = userPrompt(bodies[2]);
    expect(retry).toContain("PERBAIKI");
    expect(retry).toContain('"@AnimeZoneg6"');
    expect(retry).toContain('"2 November 2026"');
    expect(retry).toContain("Sudut caption: dibuka lewat cerita");
    expect(report.variants.map((variant) => variant.caption.headline)).toEqual([CLEAN_REUPLOAD_CASES[0].headline, CLEAN_REUPLOAD_CASES[1].headline, CLEAN_REUPLOAD_CASES[2].headline]);
    expect(report.variants[1].angle).toBe("Cerita & suasana");
    expect(report.variants[1].editorial).toMatchObject({ retries: 1, clean: true, removed: [] });
    expect(report.variants[1].editorial!.initial.map((item) => item.rule)).toContain("handle");
    expect(report.variants[0].editorial).toMatchObject({ retries: 0, clean: true });
    expect(report.editorial?.rounds).toBe(1);
    // The first prompt carried the bans for the type and the post's date; the context's import lead
    // ("Post X dari @akun (Nama), tanggal:") is left out of it, the post stays in the source block.
    const first = userPrompt(bodies[1]);
    expect(first).toContain("ATURAN REDAKSI");
    expect(first).toContain("Tanggal post sumber: 2 November 2026");
    expect(first).toContain("Konteks editorial (arah utama caption, pertahankan maknanya): Isi post sumber: They really animated");
    expect(first).not.toContain("Video dari akun @AnimeZoneg6");
    expect(first).toContain("Post sumber (X) dari @ImjJarnail");
  });

  test("a single caption (generateDetailed) is written again the same way", async () => {
    const bodies = fakeAI([rawCaption(REUPLOAD_CASES[1]), rawCaption(CLEAN_REUPLOAD_CASES[0])]);
    const report = await captionEngine.generateDetailed({ context: "Bleach", sourcePost: POST, typePreset: REUPLOAD, useAI: true, aiConfig: AI } as any);
    expect(bodies).toHaveLength(2);
    expect(report.caption.hook).toBe(CLEAN_REUPLOAD_CASES[0].hook);
    expect(report.editorial).toMatchObject({ rounds: 1, variants: [{ retries: 1, clean: true }] });
  });

  test("a switched-off ban is neither asked for nor enforced", async () => {
    const styleRules = normalizeStyleRules({ editorial: Object.fromEntries(EDITORIAL_RULE_IDS.map((rule) => [rule, { reupload: false }])) });
    const bodies = fakeAI([rawCaption(REUPLOAD_CASES[0])]);
    const [variant] = (await captionEngine.generateVariants({ context: "Bleach", sourcePost: POST, typePreset: REUPLOAD, styleRules, useAI: true, aiConfig: AI } as any, { count: 1 })).variants;
    expect(bodies).toHaveLength(1);
    expect(userPrompt(bodies[0])).not.toContain("ATURAN REDAKSI");
    expect(variant.caption.hook).toContain("@AnimeZoneg6");
  });

  test("the loop on its own: bounded retries, the better answer kept, the rest cleaned", async () => {
    const make = (hook: string) => ({ angle: "A", caption: caption({ hook }), warnings: [] as Array<{ field: string; code: string; modelValue?: string }> });
    let calls = 0;
    const { variants, report } = await reviseForEditorialRules([make("Diunggah @abc pada 2 November 2026. Momennya indah.")], ALL, async () => { calls += 1; return [make("Masih diunggah ulang. Momennya indah.")]; });
    expect(calls).toBe(2);
    expect(variants[0].caption.hook).toBe("Momennya indah.");
    expect(report.variants[0]).toMatchObject({ retries: 2, clean: false });
    // No AI answer: straight to cleaning.
    const none = await reviseForEditorialRules([make("Akun X @abc membagikan ini. Momennya indah.")], ALL, async () => null);
    expect(none.report.rounds).toBe(0);
    expect(none.variants[0].caption.hook).toBe("Momennya indah.");
  });
});

describe("the first caption prefers clean options", () => {
  const option = (headline: string, warnings: Array<{ field: string; code: string; modelValue?: string }> = []) => {
    const parts = sanitizeStructuredCaption({ headline, hook: `${headline}: pembuka`, body: "Isi.", engagement: "?", hashtags: ["#a"], copyright: [], disclaimer: "" } as any);
    return { angle: headline, caption: parts, warnings, provenance: {} as any, copyrightSuggestions: [] };
  };
  const cleaned = [{ field: "hook", code: "editorial_removed", modelValue: "Akun X @abc membagikan ini." }];

  test("the judge only sees the options that kept to the bans; its pick maps back", async () => {
    let seen: string[] = [];
    const result = await bestOfThreeCaption({ context: "Bleach", useAI: true } as any, { tones: [], length: "", notes: "" } as any, {
      generate: async () => ({ usedAI: true, facts: {}, variants: [option("A", cleaned), option("B"), option("C")] }) as any,
      pick: async (_input, candidates) => { seen = candidates.map((candidate) => candidate.caption.headline); return { index: 1, reason: "Paling pas.", usedAI: true }; },
    });
    expect(seen).toEqual(["B", "C"]);
    expect(result.chosenIndex).toBe(2);
  });

  test("one clean option is kept without asking; none clean: all are judged", async () => {
    let asked = false;
    const one = await pickPreferringClean([option("A", cleaned), option("B"), option("C", cleaned)] as any, async () => { asked = true; return { index: 0, reason: "", usedAI: true }; });
    expect(one).toEqual({ index: 1, reason: CLEAN_ONLY_REASON, usedAI: false });
    expect(asked).toBe(false);
    const all = await pickPreferringClean([option("A", cleaned), option("B", cleaned)] as any, async (candidates) => ({ index: candidates.length - 1, reason: "x", usedAI: true }));
    expect(all.index).toBe(1);
  });
});

describe("approved examples reach every prompt", () => {
  const rules = normalizeStyleRules({ examples: [
    { id: "a", type: "reupload", headline: "Masih Ingat Bankai Ichigo?", caption: "CONTOH-BERSIH: Tensa Zangetsu pertama kali muncul.", addedAt: "2026-11-05T00:00:00Z" },
    { id: "b", type: "reupload", headline: "Klip dari @someone", caption: "CONTOH-MELANGGAR: Video ini diunggah oleh @someone.", addedAt: "2026-11-06T00:00:00Z" },
  ] });

  test("the first caption (best of three with the real engine): the type's examples, minus one that breaks a ban", async () => {
    const bodies = fakeAI([rawCaption(CLEAN_REUPLOAD_CASES[0])]);
    await bestOfThreeCaption({ context: "Bleach", typePreset: REUPLOAD, styleRules: rules, useAI: true, aiConfig: AI } as any, { tones: [], length: "", notes: "" } as any);
    const prompt = userPrompt(bodies[0]);
    expect(prompt).toContain("CONTOH-BERSIH");
    expect(prompt).not.toContain("CONTOH-MELANGGAR");
  });

  test("Tulis ulang bagian ini: the rules go with the rewrite and its text is held to the bans", async () => {
    const asked: string[] = [];
    const replies = ["Akun X @abc membagikan momen ini pada 2 November 2026.", "Momen ini masih bikin merinding."];
    const chat = async (messages: Array<{ role: string; content: string }>) => { asked.push(messages[1].content); return replies[asked.length - 1] ?? null; };
    const text = await rewriteCaptionPart({ caption: caption(), part: "hook", instruction: "Versi lain", rules: "ATURAN REDAKSI (contoh)\nCONTOH-BERSIH", editorial: ALL }, chat);
    expect(text).toBe("Momen ini masih bikin merinding.");
    expect(asked[0]).toContain("CONTOH-BERSIH");
    expect(asked[1]).toContain("PERBAIKI");
    // Both answers break a ban: the breaking sentences are taken out, or the rewrite fails in words.
    const stubborn = async () => "Diunggah oleh @abc. Momennya indah.";
    expect(await rewriteCaptionPart({ caption: caption(), part: "hook", instruction: "x", editorial: ALL }, stubborn)).toBe("Momennya indah.");
    await expect(rewriteCaptionPart({ caption: caption(), part: "headline", instruction: "x", editorial: ALL }, async () => "Unggahan Viral")).rejects.toThrow("aturan redaksi");
    // Without bans the text is returned as written (one call).
    expect(await rewriteCaptionPart({ caption: caption(), part: "hook", instruction: "x" }, async () => "Diunggah oleh @abc.")).toBe("Diunggah oleh @abc.");
  });
});

describe("copyright: a franchise preset or a web result about the work, never a guess", () => {
  const presets = normalizeFranchises([
    { match: ["Pokémon", "Pokemon"], copyright: "© Pokémon/Nintendo/Creatures/GAME FREAK" },
    { match: "Pokémon Horizons", copyright: "© Nintendo/Creatures/GAME FREAK/TV Tokyo/ShoPro/JR Kikaku © Pokémon" },
    { match: [], copyright: "© nothing to match" },
    { match: ["Bleach"], copyright: "" },
  ]);

  test("presets: accents folded, whole words, the longest word wins, titles only", () => {
    expect(presets).toHaveLength(2);
    expect(copyrightLine("(c) Kodansha")).toBe("© Kodansha");
    expect(matchFranchiseCopyright(presets, ["Pokemon Concierge"])?.copyright).toBe("© Pokémon/Nintendo/Creatures/GAME FREAK");
    expect(matchFranchiseCopyright(presets, ["Pokémon Horizons: The Series"])?.match).toEqual(["Pokémon Horizons"]);
    expect(matchFranchiseCopyright(presets, ["Hatsune Miku: Colorful Stage"])).toBeNull();
    expect(matchFranchiseCopyright(presets, ["Pokemonster"])).toBeNull();
    expect(matchFranchiseCopyright([], ["Pokémon"])).toBeNull();
  });

  test("a Hatsune Miku song never gets '© Pokémon/Nintendo' from a search that merely mentions Pokémon", () => {
    const model = caption({ copyright: ["© Pokémon/Nintendo"] });
    model.metadata.title = "Hatsune Miku";
    const web = {
      supportedText: [], queries: [],
      sources: [{ title: "Hatsune Miku x Pokémon collab announced", uri: "https://example.test/collab" }, { title: "Pokémon news", uri: "https://example.test/pokemon" }],
      supports: [{ text: "Pokémon and Nintendo team up with Hatsune Miku for Project VOLTAGE.", sourceIndices: [1] }],
    };
    const out = enforceVerifiedMetadata(model, { title: { value: "Hatsune Miku", source: "manual", confidence: 1 } }, "Hatsune Miku", { webGrounding: web, franchises: presets });
    expect(out.caption.copyright).toEqual([]);
    expect(out.copyrightSuggestions).toEqual(["© Pokémon/Nintendo"]);
    expect(out.provenance.copyright).toMatchObject({ value: "", source: "omitted" });
  });

  test("a web result whose title is the work, holding every rights holder, backs the line", () => {
    const model = caption({ copyright: ["© Crypton Future Media, INC."] });
    const web = {
      supportedText: [], queries: [],
      sources: [{ title: "Hatsune Miku - Crypton Future Media", uri: "https://example.test/miku" }],
      supports: [{ text: "Hatsune Miku is a singing voice by Crypton Future Media, INC.", sourceIndices: [0] }],
    };
    const out = enforceVerifiedMetadata(model, { title: { value: "Hatsune Miku", source: "manual", confidence: 1 } }, "", { webGrounding: web });
    expect(out.caption.copyright).toEqual(["© Crypton Future Media, INC."]);
    expect(out.provenance.copyright).toMatchObject({ status: "web_grounded", sourceUrl: "https://example.test/miku" });
  });

  test("the preset for the work's title is the line, in the prompt and in the caption", async () => {
    const out = enforceVerifiedMetadata(caption({ copyright: ["© Game Freak (tebakan)"] }), { title: { value: "Pokémon Concierge", source: "manual", confidence: 1 } }, "", { franchises: presets });
    expect(out.caption.copyright).toEqual(["© Pokémon/Nintendo/Creatures/GAME FREAK"]);
    expect(out.provenance.copyright).toMatchObject({ status: "verified", source: "franchise_preset" });
    expect(out.copyrightSuggestions).toEqual(["© Game Freak (tebakan)"]);

    const bodies = fakeAI(["## Pokémon Concierge Hadir\n\nPembuka yang cukup panjang.\n\nIsi yang cukup panjang.\n\nAnime/Film: Pokémon Concierge\n\nSuka?\n\n#a #b #c #d #e"]);
    const report = await captionEngine.generateDetailed({ context: "Pokémon Concierge", titleHint: "Pokémon Concierge", styleRules: normalizeStyleRules({ franchises: presets }), useAI: true, aiConfig: AI } as any);
    expect(userPrompt(bodies[0])).toContain("Copyright: © Pokémon/Nintendo/Creatures/GAME FREAK");
    expect(report.caption.copyright).toEqual(["© Pokémon/Nintendo/Creatures/GAME FREAK"]);
  });
});

describe("unknown fields are left out", () => {
  test("no 'Studio: Tidak terverifikasi', no 'TBA' lines; a known studio stays", () => {
    const model = caption();
    model.metadata = { title: "Bleach", studio: "Tidak terverifikasi", genreStatus: "TBA", release: "" };
    const out = enforceVerifiedMetadata(model, { title: { value: "Bleach", source: "manual", confidence: 1 } }, "Bleach");
    expect(out.caption.metadata).toEqual({ title: "Bleach", studio: "", genreStatus: "", release: "" });
    expect(out.caption.renderedCaption).toContain("Anime/Film: Bleach");
    expect(out.caption.renderedCaption).not.toMatch(/Studio:|Genre\/Status:|Release:|Tidak terverifikasi|TBA/);
    expect(out.provenance.studio).toMatchObject({ status: "editorial_fallback", value: "", source: "omitted" });

    const known = enforceVerifiedMetadata(model, { title: { value: "Bleach", source: "manual", confidence: 1 }, studio: { value: "Pierrot", source: "jikan", confidence: 0.95 } }, "Bleach");
    expect(known.caption.renderedCaption).toContain("Anime/Film: Bleach\nStudio: Pierrot");
    // The model's own studio, backed by nothing: not written (a warning says why).
    const guessed = caption();
    guessed.metadata = { title: "Bleach", studio: "Studio Ajaib", genreStatus: "", release: "" };
    const dropped = enforceVerifiedMetadata(guessed, {}, "Bleach");
    expect(dropped.caption.metadata.studio).toBe("");
    expect(dropped.warnings.map((warning) => warning.code)).toContain("studio_unverified");
  });

  test("with nothing known the data block is left out entirely", () => {
    const empty = caption();
    empty.metadata = { title: "", studio: "", genreStatus: "", release: "" };
    expect(renderStructuredCaption(empty)).not.toContain(":");
  });
});
