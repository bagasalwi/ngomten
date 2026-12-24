import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  contentOriginFromMetadata, contextFromSourcePost, formatSourcePostForPrompt, mentionsOrigin, parseSourcePost, sourceCreditSuggestion,
  sourcePostFromFxtwitter, sourcePostFromMetadata, suggestContentOrigin,
} from "../packages/shared/src/source-post";
import { captionEngine, removeSentences, sanitizeInputTitle, withoutUnverifiedClaims } from "../packages/caption-engine/src";
import { blockingIssues, publishReadiness, renderReadiness } from "../apps/web/src/lib/output-readiness";
import { MOKULTUR_CAPTION_PROFILE } from "./helpers/mokultur-caption";

/**
 * Spec 2 Nov 2026 (P0-4, P0-5): an X import keeps its post (account, the video's source account,
 * replies); the AI reads it and follows the uploader's corrections ("Is this ai?" → "Yep"); the
 * origin (AI, fan made) is suggested and must be named; claims no source backs stay out.
 */

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

// fxtwitter v2 /conversation for the Bleach post (trimmed): "They really animated Rukia and Renji's wedding".
const conversation = JSON.parse(readFileSync("tests/fixtures/fxtwitter-conversation-bleach.json", "utf8"));
const post = sourcePostFromFxtwitter(conversation)!;

describe("the imported post", () => {
  test("account, the video's source account, time and replies paired with what they answer", () => {
    expect(post.author).toEqual({ handle: "ImjJarnail", name: "Innocent Killer" });
    expect(post.publisher?.handle).toBe("AnimeZoneg6");
    expect(post.text).toStartWith("They really animated Rukia and Renji's wedding");
    expect(post.createdAt).toBe("2026-11-02T05:07:00.000Z");
    const yep = post.replies.find((reply) => reply.byAuthor && reply.text === "Yep");
    expect(yep?.answers).toEqual({ handle: "IMPOSTA66", text: "Is this ai?" });
    // Stored and read back as content metadata.
    expect(sourcePostFromMetadata([{ key: "x_post", value: JSON.stringify(post) }])?.id).toBe(post.id);
    expect(parseSourcePost("{broken")).toBeNull();
  });

  test("origin: the uploader's 'Yep' to 'Is this ai?' says AI; words in the post say fan made", () => {
    expect(suggestContentOrigin(post)).toMatchObject({ origin: "ai_generated" });
    expect(suggestContentOrigin(post)!.reason).toContain("Is this ai?");
    const fan = { ...post, text: "Insane fan animation of the finale", replies: [] };
    expect(suggestContentOrigin(fan)).toMatchObject({ origin: "fan_made" });
    expect(suggestContentOrigin({ ...post, text: "Frieren's spell in this scene is beautiful", replies: [] })).toBeNull();
    // The person's choice wins over the import's suggestion.
    const rows = [
      { key: "content_origin", value: "ai_generated", sourceName: "auto", createdAt: "2026-11-02T08:00:00Z" },
      { key: "content_origin", value: "fan_made", sourceName: "manual", createdAt: "2026-11-02T07:00:00Z" },
    ];
    expect(contentOriginFromMetadata(rows)).toEqual({ origin: "fan_made", confirmed: true });
    expect(contentOriginFromMetadata(rows.slice(0, 1))).toEqual({ origin: "ai_generated", confirmed: false });
  });

  test("credit and context come from the post; the prompt carries the uploader's answers and the rule", () => {
    expect(sourceCreditSuggestion(post)).toBe("Sumber: X / @AnimeZoneg6");
    expect(sourceCreditSuggestion({ ...post, publisher: null })).toBe("Sumber: X / @ImjJarnail");
    expect(contextFromSourcePost(post)).toContain("Post X dari @ImjJarnail (Innocent Killer), 2026-11-02: They really animated");
    expect(contextFromSourcePost(post)).toContain("Video dari akun @AnimeZoneg6");
    const prompt = formatSourcePostForPrompt(post, "ai_generated");
    expect(prompt).toContain('"Is this ai?" → pengunggah: "Yep"');
    expect(prompt).toContain("DIBUAT DENGAN AI");
    expect(prompt).toContain("ikuti koreksi itu");
    expect(mentionsOrigin("Seorang Fan Membuat Video AI Pernikahan Rukia dan Renji", "ai_generated")).toBe(true);
    expect(mentionsOrigin("Pernikahan Rukia dan Renji Akhirnya Dianimasikan", "ai_generated")).toBe(false);
  });

  test("the import's own label is never a work title ('X Post 2117…')", () => {
    expect(sanitizeInputTitle("X Post 2117121272467362171")).toBeUndefined();
    expect(sanitizeInputTitle("Bleach")).toBe("Bleach");
  });

  test("the caption prompt holds the post instead of the bare text", async () => {
    const bodies: any[] = [];
    globalThis.fetch = (async (input: any, init?: any) => {
      if (String(input).endsWith("/chat/completions")) { bodies.push(JSON.parse(String(init?.body))); return new Response("busy", { status: 429 }); }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as typeof fetch;
    await captionEngine.generateVariants({ context: "Bleach", sourceText: post.text, sourcePost: post, contentOrigin: "ai_generated", useAI: true, profile: MOKULTUR_CAPTION_PROFILE, aiConfig: { apiBase: "https://ai.test/v1", apiKey: "k", model: "m", webSearch: false } } as any, { count: 3 });
    const user = bodies[0].messages[1].content as string;
    expect(user).toContain("Post sumber (X) dari @ImjJarnail");
    expect(user).toContain("Jawaban pengunggah");
    expect(user).not.toContain(`Teks sumber: ${post.text}`);
  });
});

describe("claims no source backs", () => {
  const caption = {
    headline: "Seorang Fan Membuat Video AI Pernikahan Rukia dan Renji",
    hook: "Video AI pernikahan Rukia dan Renji ramai dibagikan.",
    body: "Komunitas terbelah soal video ini. Adaptasi season pertama dipuji habis-habisan. Videonya berdurasi hampir dua menit.",
    engagement: "Kamu tim mana?", metadata: { title: "Bleach", studio: "", genreStatus: "", release: "" }, copyright: [], disclaimer: "", hashtags: [], renderedCaption: "",
  } as any;

  test("the check keeps only sentences really in the option", async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ options: [{ option: 1, unsupported: ["Komunitas terbelah soal video ini.", "Adaptasi season pertama dipuji habis-habisan.", "Sebuah kalimat yang tidak ada di caption."] }] }) } }] }), { status: 200 })) as typeof fetch;
    const claims = await captionEngine.findUnsupportedClaims({ context: "Bleach", sourcePost: post, useAI: true, aiConfig: { apiBase: "https://ai.test/v1", apiKey: "k", model: "m" } } as any, [{ caption }]);
    expect(claims).toEqual([[{ sentence: "Komunitas terbelah soal video ini.", repaired: "" }, { sentence: "Adaptasi season pertama dipuji habis-habisan.", repaired: "" }]]);
  });

  test("a sentence that is only partly unproven keeps the rest of its facts, and never gains one", async () => {
    const partly = "Serial ini digarap Shaft dengan sutradara Akiyuki Shinbou dan berjumlah 44 episode.";
    const one = { ...caption, body: `Videonya berdurasi hampir dua menit. ${partly}` };
    const answer = async (perbaikan: string) => {
      globalThis.fetch = (async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ options: [{ option: 1, unsupported: [{ kalimat: partly, perbaikan }] }] }) } }] }), { status: 200 })) as any;
      const [[claim]] = (await captionEngine.findUnsupportedClaims({ context: "Bleach", useAI: true, aiConfig: { apiBase: "https://ai.test/v1", apiKey: "k", model: "m" } } as any, [{ caption: one }]))!;
      return withoutUnverifiedClaims(one, [{ code: "unverified_claim", modelValue: claim.sentence, repaired: claim.repaired }]).body;
    };
    expect(await answer("Serial ini digarap Shaft dengan sutradara Akiyuki Shinbou")).toBe("Videonya berdurasi hampir dua menit. Serial ini digarap Shaft dengan sutradara Akiyuki Shinbou.");
    // A name or a number that was not in the sentence, the whole sentence again, or a stump: it goes as before.
    for (const wrong of ["Serial ini digarap Shaft dengan sutradara Kenjirou Okada.", "Serial ini digarap Shaft dan berjumlah 22 episode.", partly, "Serial ini.", ""]) expect(await answer(wrong)).toBe("Videonya berdurasi hampir dua menit.");
  });

  test("used options leave them out; the headline stays", () => {
    const warnings = [{ field: "body", code: "unverified_claim", modelValue: "Komunitas terbelah soal video ini." }, { field: "body", code: "unverified_claim", modelValue: "Adaptasi season pertama dipuji habis-habisan." }];
    const clean = withoutUnverifiedClaims(caption, warnings);
    expect(clean.body).toBe("Videonya berdurasi hampir dua menit.");
    expect(clean.headline).toBe(caption.headline);
    expect(clean.renderedCaption).not.toContain("Komunitas terbelah");
    expect(withoutUnverifiedClaims(caption, [])).toBe(caption);
    expect(removeSentences("Satu kalimat panjang di sini. Dua.", ["satu kalimat panjang di sini."])).toBe("Dua.");
  });
});

describe("origin in the readiness checks", () => {
  const output = { type: "video", config: { layoutStyle: "classic-white", headline: "Pernikahan Rukia dan Renji Akhirnya Dianimasikan", source: "" } };

  test("AI content must say so in the headline and the caption", () => {
    const issues = renderReadiness(output, [], { origin: "ai_generated", confirmed: true, fromPost: true });
    expect(issues[0]).toMatchObject({ field: "headline", task: "judul" });
    expect(issues[0].message).toContain("video AI");
    const named = { ...output, config: { ...output.config, headline: "Seorang Fan Membuat Video AI Pernikahan Rukia dan Renji" } };
    expect(renderReadiness(named, [], { origin: "ai_generated", confirmed: true })).toEqual([]);
    expect(publishReadiness(named, [], "Pernikahan Rukia dan Renji akhirnya tayang.", { origin: "ai_generated", confirmed: true })[0]).toMatchObject({ field: "caption" });
    expect(publishReadiness(named, [], "Seorang fan membuat video AI pernikahan Rukia dan Renji.", { origin: "ai_generated", confirmed: true })).toEqual([]);
  });

  test("an imported post without a settled origin warns before posting, without blocking", () => {
    const named = { ...output, config: { ...output.config, headline: "Momen Rukia dan Renji" } };
    const issues = publishReadiness(named, [], "Caption yang ditulis.", { origin: null, confirmed: false, fromPost: true });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ field: "origin", blocking: false });
    expect(blockingIssues(issues)).toEqual([]);
    expect(publishReadiness(named, [], "Caption.", { origin: "tidak_jelas", confirmed: true })[0].field).toBe("origin");
    expect(publishReadiness(named, [], "Caption.", { origin: "resmi", confirmed: true, fromPost: true })).toEqual([]);
  });
});
