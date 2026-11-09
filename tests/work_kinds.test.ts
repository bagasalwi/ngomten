import { describe, expect, test } from "bun:test";
import {
  CAPTION_ENTITY_TYPES, DEFAULT_WORK_KINDS, WORK_KIND_IDS, detectWorkKind, kindHasDataBlock, mergeWorkKindPresets,
  normalizeKindHashtags, resolveWorkKind, workKindInstruction, workKindPreset,
} from "../packages/caption-engine/src/work-kinds";
import { buildCaptionTags, formatCaptionCategory } from "../packages/caption-engine/src/tags";
import { enforceVerifiedMetadata, HASHTAG_MAX, HASHTAG_MIN, captionEngine, validateStructuredCaption } from "../packages/caption-engine/src";
import { factsFromMetadataRows, formatFactsForPrompt } from "../packages/caption-engine/src/facts";
import { renderStructuredCaption } from "../packages/caption-engine/src/render";
import { configForIdentity } from "../packages/content-engine/src/content-type";
import { WorkIdentitySchema, workIdentityFromMetadata, workIdentityValues } from "../packages/shared/src/work-identity";

/** Jenis karya (9 Nov 2026): captions beyond anime and film (music, game, series, a person, an event, a topic). */

const MILET = `Kabar mengejutkan datang dari milet. Saat menjalani tur nasionalnya, tangan kiri milet tiba-tiba lumpuh menjelang konsernya di Aichi pada 8 November. Meski begitu, milet tetap naik ke panggung.`;

describe("jenis karya", () => {
  test("eight kinds offered; anime and film alone carry the data block; badges per kind", () => {
    expect(WORK_KIND_IDS).toEqual(["anime", "film", "series", "music", "game", "person", "event", "general"]);
    expect(CAPTION_ENTITY_TYPES).toContain("studio");
    expect(WORK_KIND_IDS.filter((id) => DEFAULT_WORK_KINDS[id].dataBlock)).toEqual(["anime", "film"]);
    expect([kindHasDataBlock("music"), kindHasDataBlock("anime"), kindHasDataBlock(null), kindHasDataBlock(undefined)]).toEqual([false, true, true, true]);
    expect(buildCaptionTags("music", undefined, "Know Your Culture")).toEqual(["Know Your Culture", "Music"]);
    expect(formatCaptionCategory("game", undefined, "Know Your Culture")).toBe("Know Your Culture, Game");
    expect(formatCaptionCategory("person", undefined, "Know Your Culture")).toBe("Know Your Culture");
    expect(formatCaptionCategory("anime", undefined, "Know Your Culture")).toBe("Know Your Culture, Anime");
  });

  test("the kind is read from the texts: a concert is music, a console a game, a tie is nothing", () => {
    expect(detectWorkKind(MILET)).toBe("music");
    expect(detectWorkKind("Monster Hunter Wilds dapat update besar di PS5 dan Steam, developer Capcom tambah monster baru.")).toBe("game");
    expect(detectWorkKind("Alice in Borderland season 3: serial live action Netflix tayang September.")).toBe("series");
    expect(detectWorkKind("Your Name kembali ke layar lebar versi 4K, tayang di bioskop CGV 2 Desember.")).toBe("film");
    expect(detectWorkKind("Frieren season 2 diumumkan, studio Madhouse kembali menangani animasinya.")).toBe("anime");
    expect(detectWorkKind("Anime Festival Asia Jakarta umumkan jadwal booth dan meet and greet.")).toBe("event");
    expect(detectWorkKind("Satu game dan satu anime.")).toBeNull();
    expect(detectWorkKind("", null, undefined)).toBeNull();
    expect(detectWorkKind("Cuaca hari ini cerah.")).toBeNull();
    // Identitas wins over the words; without it the words decide; nothing is nothing.
    expect(resolveWorkKind("anime", MILET)).toEqual({ kind: "anime", source: "identity" });
    expect(resolveWorkKind(null, MILET)).toEqual({ kind: "music", source: "detected" });
    expect(resolveWorkKind(undefined, "Halo")).toEqual({ kind: null, source: null });
  });

  test("presets: workspace edits on top of the defaults; hashtags normalised; the prompt block", () => {
    const merged = mergeWorkKindPresets({ music: { guidance: "Gaya kami.", hashtags: "#JPop, #MusikJepang #JPop" }, game: { guidance: "   " }, bogus: { guidance: "x" } });
    expect(merged.music).toMatchObject({ guidance: "Gaya kami.", hashtags: ["#jpop", "#musikjepang"], badge: "Music", dataBlock: false });
    expect(merged.game.guidance).toBe(DEFAULT_WORK_KINDS.game.guidance);
    expect(merged.anime).toEqual(DEFAULT_WORK_KINDS.anime);
    expect(normalizeKindHashtags(["#A", "b c", "", "#ミレイ", 1, 2, 3, 4, 5, 6, 7])).toHaveLength(8);
    expect(workKindPreset("music", { music: { hashtags: ["#jrock"] } })?.hashtags).toEqual(["#jrock"]);
    expect(workKindPreset("music", null)).toBe(DEFAULT_WORK_KINDS.music);
    expect(workKindPreset(null)).toBeNull();
    const block = workKindInstruction(DEFAULT_WORK_KINDS.music);
    expect(block).toContain("Jenis karya: Musik.");
    expect(block).toContain("Kabar mengejutkan datang dari milet");
    expect(block).toContain("Jangan tulis baris Anime/Film");
    expect(workKindInstruction(null)).toBe("");
    // The facts block for a kind without a data block names the subject and forbids the lines.
    const facts = formatFactsForPrompt({ entityType: "music", title: { value: "milet", source: "manual", confidence: 1 } }, { dataBlock: false });
    expect(facts).toContain("Nama / judul: milet");
    expect(facts).toContain("Jangan tulis baris Anime/Film");
    expect(facts).not.toContain("Studio: TBA");
  });

  test("a music caption keeps no data lines, even when the model wrote them; Japanese hashtags count", () => {
    const facts = { entityType: "music" as const, title: { value: "milet", source: "manual" as const, confidence: 1 } };
    const caption = {
      headline: "Cepat sembuh, milet", hook: "Kabar mengejutkan datang dari milet.", body: "Tangan kirinya lumpuh menjelang konser di Aichi.",
      metadata: { title: "milet", studio: "Sony Music", genreStatus: "J-Pop", release: "2026" }, engagement: "Kirim doa kalian di kolom komentar.",
      copyright: [], disclaimer: "", hashtags: ["#milet", "#ミレイ", "#jpop", "#musikjepang", "#getwellsoonmilet", "#jmusic"], renderedCaption: "",
    };
    const { caption: checked, provenance } = enforceVerifiedMetadata(caption, facts, MILET, { kind: "music" });
    expect(checked.metadata).toEqual({ title: "", studio: "", genreStatus: "", release: "" });
    expect(provenance.title).toEqual({ status: "editorial_fallback", value: "", source: "omitted" });
    expect(checked.renderedCaption).not.toContain("Anime/Film");
    expect(renderStructuredCaption(checked)).toContain("#ミレイ");
    // Validation: 5–8 hashtags, lowercase (Japanese has no case), no title needed for music.
    expect(validateStructuredCaption(checked, { disclaimer: "", kind: "music" }).errors).toEqual([]);
    expect(validateStructuredCaption({ ...checked, hashtags: checked.hashtags.slice(0, 4) }, { disclaimer: "", kind: "music" }).errors.some((e) => e.includes(`${HASHTAG_MIN} to ${HASHTAG_MAX}`))).toBe(true);
    expect(validateStructuredCaption(checked, { disclaimer: "" }).errors).toContain("Metadata title is required");
    // Anime keeps the block as before.
    const anime = enforceVerifiedMetadata({ ...caption, metadata: { title: "Another" } }, { entityType: "anime", title: { value: "Another", source: "manual", confidence: 1 } }, "Another", { kind: "anime" });
    expect(anime.caption.metadata.title).toBe("Another");
  });

  test("the deterministic caption of a music news: no data block, the kind's filler hashtags, the Music badge", async () => {
    const report = await captionEngine.generateDetailed({ context: MILET, sourceText: MILET, useAI: false, brandHashtag: "#mokultur", brandCategory: "Know Your Culture", fallbackTitle: "snapgram.io_geet44kcq8r9" });
    expect(report.workKind).toEqual({ id: "music", source: "detected" });
    expect(report.category).toBe("Know Your Culture, Music");
    expect(report.caption.metadata).toEqual({ title: "", studio: "", genreStatus: "", release: "" });
    expect(report.caption.renderedCaption).not.toContain("Anime/Film");
    expect(report.caption.hashtags).toHaveLength(5);
    expect(report.caption.hashtags).toEqual(expect.arrayContaining(["#jpop", "#musikjepang", "#jmusic"]));
    expect(report.caption.hashtags).not.toContain("#animeclassic");
    // Identitas as anime: the old behaviour, with its data block and tags.
    const anime = await captionEngine.generateDetailed({ context: "Another kembali dibahas.", useAI: false, verifiedFacts: { entityType: "anime", title: { value: "Another", source: "manual", confidence: 1 } }, brandCategory: "Know Your Culture" });
    expect(anime.workKind).toEqual({ id: "anime", source: "identity" });
    expect(anime.caption.metadata.title).toBe("Another");
    expect(anime.category).toBe("Know Your Culture, Anime");
  });

  test("Identitas accepts every kind; season only for anime, film and series; the design badge follows", () => {
    expect(WorkIdentitySchema.parse({ title: "milet", entityType: "music", season: "Season 1" })).toEqual({ title: "milet", entityType: "music", season: "" });
    expect(WorkIdentitySchema.parse({ title: "Alice in Borderland", entityType: "series", season: "Season 3" }).season).toBe("Season 3");
    expect(WorkIdentitySchema.safeParse({ title: "x", entityType: "studio" }).success).toBe(false);
    const rows = Object.entries(workIdentityValues(WorkIdentitySchema.parse({ title: "milet", entityType: "music" }))).map(([key, value]) => ({ key, value, confidence: 1 }));
    expect(workIdentityFromMetadata(rows)).toEqual({ title: "milet", entityType: "music", season: "" });
    expect(factsFromMetadataRows(rows).entityType).toBe("music");
    const brand = { category: "Know Your Culture" };
    expect(configForIdentity({ category: "Know Your Culture, Anime" }, "music", brand)).toEqual({ category: "Know Your Culture, Music" });
    expect(configForIdentity({ category: "Know Your Culture, Music" }, "person", brand)).toEqual({ category: "Know Your Culture" });
    expect(configForIdentity({ category: "Know Your Culture, Music" }, "music", brand)).toBeNull();
    expect(configForIdentity({ category: "Edisi Khusus" }, "music", brand)).toBeNull();
  });
});
