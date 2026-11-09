import { describe, expect, test } from "bun:test";
import { CONTENT_TYPE_IDS, DEFAULT_CONTENT_TYPES, contentTypeFromMetadata, contentTypeInstruction, mergeContentTypePresets, taglineForContentType } from "../packages/caption-engine/src/content-types";
import { DEFAULT_BANNED_PHRASES, bannedPhrasesIn, formatStyleRulesForPrompt, normalizeStyleRules, pickExamples, stripEnglishDisclaimer, styleWarnings } from "../packages/caption-engine/src/style-rules";
import { configForContentType, configForIdentity } from "../packages/content-engine/src/content-type";

/** Spec 2 Nov 2026 (P1-1, P1-2, P1-6): Tipe konten presets, caption style rules with approved examples, the badge from Identitas. */

describe("Tipe konten", () => {
  test("three types with Mokultur's defaults; workspace edits sit on top, blanks fall back", () => {
    expect(CONTENT_TYPE_IDS).toEqual(["news", "reupload", "fan"]);
    expect(DEFAULT_CONTENT_TYPES.news.tagline).toBeNull();
    expect(DEFAULT_CONTENT_TYPES.reupload.tagline).toBe("");
    expect(DEFAULT_CONTENT_TYPES.fan.requiresOrigin).toBe(true);
    const merged = mergeContentTypePresets({ reupload: { headline: "Pola judul kami", tagline: "ARSIP" }, fan: { headline: "   " }, bogus: { headline: "x" } });
    expect(merged.reupload).toMatchObject({ headline: "Pola judul kami", tagline: "ARSIP", caption: DEFAULT_CONTENT_TYPES.reupload.caption });
    expect(merged.fan.headline).toBe(DEFAULT_CONTENT_TYPES.fan.headline);
    expect(merged.news).toEqual(DEFAULT_CONTENT_TYPES.news);
    expect(Object.keys(merged)).toEqual(["news", "reupload", "fan"]);
  });

  test("the prompt block, the tagline per type, the type from metadata", () => {
    expect(contentTypeInstruction(DEFAULT_CONTENT_TYPES.reupload)).toContain('JANGAN memakai kata "kembali"');
    expect(contentTypeInstruction(null)).toBe("");
    expect(taglineForContentType(DEFAULT_CONTENT_TYPES.news, "MOKULTUR NEWS")).toBe("MOKULTUR NEWS");
    expect(taglineForContentType(DEFAULT_CONTENT_TYPES.fan, "MOKULTUR NEWS")).toBe("");
    expect(taglineForContentType(null, "MOKULTUR NEWS")).toBe("MOKULTUR NEWS");
    expect(contentTypeFromMetadata([{ key: "content_type", value: "fan", createdAt: "2026-11-03T01:00:00Z" }, { key: "content_type", value: "news", createdAt: "2026-11-03T02:00:00Z" }, { key: "content_type", value: "nope", createdAt: "2026-11-03T03:00:00Z" }])).toBe("news");
    expect(contentTypeFromMetadata([])).toBeNull();
  });

  test("designs follow the type while their tagline is still a default; a typed tagline stays", () => {
    const presets = mergeContentTypePresets(null);
    const brand = { tagline: "MOKULTUR NEWS" };
    expect(configForContentType({ taglineCopy: "MOKULTUR NEWS", headline: "x" }, presets, "reupload", brand)).toEqual({ taglineCopy: "", headline: "x" });
    expect(configForContentType({ taglineCopy: "" }, presets, "news", brand)).toEqual({ taglineCopy: "MOKULTUR NEWS" });
    expect(configForContentType({ taglineCopy: "EDISI KHUSUS" }, presets, "fan", brand)).toBeNull();
    expect(configForContentType({ headline: "no tagline field" }, presets, "fan", brand)).toBeNull();
    expect(configForContentType({ taglineCopy: "MOKULTUR NEWS" }, presets, "news", brand)).toBeNull();
  });

  test("Identitas gives the second badge while the category is still the brand's default", () => {
    const brand = { category: "Know Your Culture" };
    expect(configForIdentity({ category: "Know Your Culture" }, "anime", brand)).toEqual({ category: "Know Your Culture, Anime" });
    expect(configForIdentity({ category: "Know Your Culture, Anime" }, "film", brand)).toEqual({ category: "Know Your Culture, Film" });
    // "Series" is the series kind's badge now (a default); a category someone typed stays.
    expect(configForIdentity({ category: "Know Your Culture, Edisi Khusus" }, "anime", brand)).toBeNull();
    expect(configForIdentity({ category: "Know Your Culture, Anime" }, "anime", brand)).toBeNull();
  });
});

describe("caption style rules", () => {
  const caption = { headline: "Judul", hook: "Pembuka. This content is for informational and entertainment purposes only.", body: "Isi yang manis dan nostalgik.", engagement: "Setuju?" };

  test("defaults, stored lists, examples capped and picked by type", () => {
    expect(normalizeStyleRules(null).banned).toEqual([...DEFAULT_BANNED_PHRASES]);
    const rules = normalizeStyleRules({ banned: [" klise ", "", "klise"], examples: Array.from({ length: 25 }, (_, i) => ({ id: `e${i}`, type: i % 2 ? "news" : "fan", caption: `Caption ${i}`, addedAt: `2026-11-0${1 + (i % 9)}T00:00:00Z` })) });
    expect(rules.banned).toEqual(["klise"]);
    expect(rules.examples).toHaveLength(20);
    const picked = pickExamples(rules.examples, "news");
    expect(picked).toHaveLength(3);
    expect(picked.every((example) => example.type === "news")).toBe(true);
    expect(pickExamples(rules.examples, null).map((e) => e.addedAt)[0] >= pickExamples(rules.examples, null).map((e) => e.addedAt)[1]).toBe(true);
  });

  test("the prompt names the bans, emoji only for jenaka, and the examples as voice", () => {
    const rules = normalizeStyleRules({ banned: ["siapa sangka"], examples: [{ id: "a", type: "news", headline: "H", caption: "Contoh caption berita.", addedAt: "2026-11-03T00:00:00Z" }] });
    const prompt = formatStyleRulesForPrompt(rules, "news");
    expect(prompt).toContain('"siapa sangka"');
    expect(prompt).toContain("Tanpa emoji.");
    expect(prompt).toContain("Contoh caption berita.");
    expect(prompt).toContain("JANGAN menyalin isinya");
    expect(formatStyleRulesForPrompt(rules, "news", { emojiAllowed: true })).toContain("Emoji secukupnya");
    expect(formatStyleRulesForPrompt(null, "news")).toBe("");
  });

  test("the English disclaimer is taken out; banned phrases left become a warning", () => {
    const { caption: cleaned, changed } = stripEnglishDisclaimer(caption);
    expect(changed).toBe(true);
    expect(cleaned.hook).toBe("Pembuka.");
    expect(stripEnglishDisclaimer({ hook: "Biasa saja.", body: "", engagement: "" }).changed).toBe(false);
    expect(bannedPhrasesIn(caption, [...DEFAULT_BANNED_PHRASES])).toEqual(["This content is for informational and entertainment purposes only", "manis dan nostalgik"]);
    expect(styleWarnings(cleaned, normalizeStyleRules(null))).toEqual([{ field: "body", code: "style_cliche", modelValue: "manis dan nostalgik" }]);
    expect(styleWarnings(cleaned, null)).toEqual([]);
  });
});
