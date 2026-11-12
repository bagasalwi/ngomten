import { describe, expect, test } from "bun:test";
import { describeReading, identityWithReference, readReference, referenceIdentity, withReferenceTitle } from "../packages/caption-engine/src/reference";
import { captionEngine } from "../packages/caption-engine/src";

/**
 * The reference text names the work (12 Nov 2026): Bagas writes the anime and the tipe konten in
 * the reference instead of filling Identitas (10 of 116 contents had it). What is written there
 * counts like Identitas: the title is looked up, the kind sets how the caption is written.
 */
describe("referensi: nama karya, jenis dan tipe dari teksnya", () => {
  test("a labelled line names the work and its kind", () => {
    expect(readReference("Anime: Hinamatsuri\nMomen ini bikin semua orang melongo.")).toMatchObject({ title: "Hinamatsuri", kind: "anime", kindSource: "written" });
    expect(readReference("film = Godzilla Minus Zero")).toMatchObject({ title: "Godzilla Minus Zero", kind: "film", kindSource: "written" });
    expect(readReference("Bahan:\n  Game : Monster Hunter Wilds  \nUpdate besar.")).toMatchObject({ title: "Monster Hunter Wilds", kind: "game" });
    expect(readReference("Lagu: \"Kimi wa Sekai\"")).toMatchObject({ title: "Kimi wa Sekai", kind: "music" });
    expect(readReference("Serial: Alice in Borderland.")).toMatchObject({ title: "Alice in Borderland", kind: "series" });
  });

  test("a quoted title beside the kind word, in either order", () => {
    expect(readReference("Anime \"Bocchi The Rock\" RESMI mendapatkan adaptasi MOVIE ANIME BARU")).toMatchObject({ title: "Bocchi The Rock", kind: "anime", kindSource: "written" });
    expect(readReference("New trailer for \"Fool Night\" anime series (by Sunrise & Shaft).")).toMatchObject({ title: "Fool Night", kind: "anime", kindSource: "written" });
    expect(readReference("Film “Perfect Blue” tayang lagi di bioskop.")).toMatchObject({ title: "Perfect Blue", kind: "film" });
  });

  test("the tipe konten line", () => {
    expect(readReference("Tipe: berita\nAnime: Frieren").contentType).toBe("news");
    expect(readReference("tipe konten : Reupload adegan").contentType).toBe("reupload");
    expect(readReference("Tipe: fan made").contentType).toBe("fan");
    expect(readReference("Tipe: video AI").contentType).toBe("fan");
    expect(readReference("Tipe: entahlah").contentType).toBeNull();
    expect(readReference("Beritanya ramai sekali.").contentType).toBeNull();
  });

  test("prose without a marker names no title; the kind is only a guess from its words", () => {
    const milet = readReference("Penyanyi Jepang milet membagikan kabar di tengah tur nasional. Saat menggelar konser di Aichi, tangan kirinya lumpuh.");
    expect(milet.title).toBeNull();
    expect(milet).toMatchObject({ kind: "music", kindSource: "detected" });
    expect(readReference("laestrygonians scene adalah salah satu scene paling mengerikan di the odyssey")).toMatchObject({ title: null });
    expect(readReference("")).toEqual({ title: null, titleSource: null, kind: null, kindSource: null, contentType: null });
  });

  test("only a labelled line becomes Identitas; a quoted mention is a hint for the lookup, never stored", () => {
    // Typed on purpose: stored as the content's Identitas (badge, Karya filter, later runs).
    expect(readReference("Anime: Hinamatsuri").titleSource).toBe("label");
    expect(referenceIdentity("Anime: Hinamatsuri\nMomen lucu.")).toEqual({ title: "Hinamatsuri", entityType: "anime", season: "" });
    expect(referenceIdentity("Lagu: Kimi wa Sekai")).toEqual({ title: "Kimi wa Sekai", entityType: "music", season: "" });
    // A post's own wording ("film \"terbaik\" tahun ini" would be a wrong Identitas).
    expect(readReference("Film \"terbaik\" tahun ini menurut gue.").titleSource).toBe("mention");
    expect(referenceIdentity("Film \"terbaik\" tahun ini menurut gue.")).toBeNull();
    expect(referenceIdentity("New trailer for \"Fool Night\" anime series")).toBeNull();
    // "Karya: …" names no kind, a sentence is no title.
    expect(referenceIdentity("Karya: Frieren")).toBeNull();
    expect(referenceIdentity("Anime: adegan ini bikin nangis semua orang yang menonton sampai habis tadi malam")).toBeNull();
    expect(referenceIdentity("")).toBeNull();
  });

  test("the Identitas a content starts with: the filled one, else a labelled line in its texts", () => {
    const empty = { title: "", entityType: "anime" as const, season: "" as const };
    const filled = { title: "Frieren", entityType: "anime" as const, season: "Season 2" as const };
    expect(identityWithReference(filled, "Film: Perfect Blue")).toBe(filled);
    expect(identityWithReference(empty, "Film: Perfect Blue")).toEqual({ title: "Perfect Blue", entityType: "film", season: "" });
    // The first text that names one wins (the reference, then the pasted source text).
    expect(identityWithReference(undefined, "Tanpa penanda.", "Game: Monster Hunter Wilds")).toEqual({ title: "Monster Hunter Wilds", entityType: "game", season: "" });
    expect(identityWithReference(empty, "Tanpa penanda.", null)).toBe(empty);
    expect(identityWithReference(undefined, "Tanpa penanda.")).toBeUndefined();
  });

  test("a sentence after the label is not a title", () => {
    expect(readReference("Anime: adegan ini bikin nangis semua orang yang menonton sampai habis tadi malam").title).toBeNull();
    expect(readReference("Anime:").title).toBeNull();
    // The label still says what kind it is.
    expect(readReference("Anime: adegan ini bikin nangis semua orang yang menonton sampai habis tadi malam").kind).toBe("anime");
  });

  test("the read-back line under the box", () => {
    expect(describeReading(readReference("Anime: Hinamatsuri\nTipe: reupload"))).toBe("Terbaca dari referensi: Hinamatsuri · Anime · Tipe Reupload adegan");
    expect(describeReading(readReference("Penyanyi milet menggelar konser dan tur nasional."))).toBe("Jenis ditebak dari teks: Musik");
    expect(describeReading(readReference("Halo semua."))).toBe("");
  });

  test("the reference's title is the title hint when Identitas has none", () => {
    expect(withReferenceTitle({ context: "Anime: Hinamatsuri\nMomen lucu." }).titleHint).toBe("Hinamatsuri");
    // Identitas wins.
    expect(withReferenceTitle({ context: "Anime: Hinamatsuri", titleHint: "Frieren" }).titleHint).toBe("Frieren");
    // The source text is read when there is no context.
    expect(withReferenceTitle({ sourceText: "Film: Perfect Blue" }).titleHint).toBe("Perfect Blue");
    const plain = { context: "Tanpa penanda." };
    expect(withReferenceTitle(plain)).toBe(plain);
  });

  test("the engine writes the kind the reference names, and Identitas still wins", async () => {
    // Words alone would say anime ("anime", "episode"); the label says game.
    const text = "Game: Monster Hunter Wilds\nKolaborasi dengan anime ini ramai dibahas sejak episode terbarunya.";
    const report = await captionEngine.generateDetailed({ context: text, useAI: false, brandCategory: "Know Your Culture" });
    expect(report.workKind).toEqual({ id: "game", source: "detected" });
    expect(report.caption.metadata).toEqual({ title: "", studio: "", genreStatus: "", release: "" });
    const identity = await captionEngine.generateDetailed({ context: text, useAI: false, verifiedFacts: { entityType: "music" }, brandCategory: "Know Your Culture" });
    expect(identity.workKind).toEqual({ id: "music", source: "identity" });
  });
});
