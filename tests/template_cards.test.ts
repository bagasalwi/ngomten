import { expect, test } from "bun:test";
import { designBaseName, groupDesigns, groupFamilies, templateFamily, templateTag, versionName } from "../apps/web/src/lib/template-cards";

const row = (id: string, name: string, format: string) => ({ id, name, doc: { format } as any, updatedAt: "2026-12-01" });

test("the Post and Reels versions of one design stand on one card", () => {
  const cards = groupDesigns([row("a", "Kaca · Lembar (Reels)", "9:16"), row("b", "Kaca · Kutipan (Post)", "4:5"), row("c", "Kaca · Lembar (Post)", "4:5"), row("d", "Kaca · Kutipan (Reels)", "9:16")]);
  expect(cards.map((card) => [card.name, card.versions.map((version) => [version.id, version.tag])])).toEqual([
    ["Kaca · Lembar", [["c", "Post 4:5"], ["a", "Reels 9:16"]]],
    ["Kaca · Kutipan", [["b", "Post 4:5"], ["d", "Reels 9:16"]]],
  ]);
});

test("a size made with Buat ukuran lain joins its design, another design with the same name does not", () => {
  expect(groupDesigns([row("a", "Poster", "4:5"), row("b", "Poster (1:1)", "1:1"), row("c", "poster (Reels)", "9:16")]).map((card) => card.versions.map((version) => version.id))).toEqual([["a", "b", "c"]]);
  // Two designs of the same size under one name: each keeps a card of its own, nothing is hidden.
  expect(groupDesigns([row("a", "Poster", "4:5"), row("b", "Poster", "4:5")]).map((card) => card.versions.map((version) => version.id))).toEqual([["a"], ["b"]]);
  // A copy is a design of its own.
  expect(groupDesigns([row("a", "Poster", "4:5"), row("b", "Poster salinan (Post)", "4:5")]).length).toBe(2);
});

test("names: only a size at the end is dropped, and a new version gets one", () => {
  expect(["Kaca · Lembar (Reels)", "Poster (4:5)", "Poster (edisi 2)", "(Post)", "Reels malam"].map(designBaseName)).toEqual(["Kaca · Lembar", "Poster", "Poster (edisi 2)", "(Post)", "Reels malam"]);
  expect([versionName("Poster", "9:16"), versionName("Poster", "4:5"), versionName("Poster", "1:1")]).toEqual(["Poster (Reels)", "Poster (Post)", "Poster (1:1)"]);
  expect(designBaseName(versionName("x".repeat(200), "9:16")).length).toBeLessThanOrEqual(120);
  expect(versionName("x".repeat(200), "9:16")).toHaveLength(120);
});

test("a bank template says its kind and shape", () => {
  expect(["tmpl_reels_card:video", "tmpl_single_image:carousel", "tmpl_cahaya_berita:carousel", "tmpl_cahaya_reels_cover:carousel"].map((key) => { const [id, type] = key.split(":"); return templateTag({ id, type, defaultConfig: {} }); }))
    .toEqual(["Reels 9:16", "Post 4:5", "Post 3:4", "Cover Reels 9:16"]);
});

test("the bank falls into families, in the order they first appear, none left out", () => {
  const bank = ["tmpl_reels_card:video", "tmpl_cahaya_berita:carousel", "tmpl_song_lyrics:video", "tmpl_cahaya_tanya:carousel", "tmpl_music_vinyl:video", "tmpl_single_image:carousel", "tmpl_news_cinematic:video", "tmpl_arcade_rilis:carousel", "tmpl_highlight_reels:video"].map((key) => { const [id, type] = key.split(":"); return { id, type }; });
  expect(groupFamilies(bank).map((family) => [family.name, family.templates.length])).toEqual([["Reels", 2], ["Cahaya", 2], ["Musik", 2], ["Gambar", 1], ["Berita", 1], ["Arcade", 1]]);
  expect(templateFamily({ id: "tmpl_stiker_berita", type: "carousel" })).toBe("Stiker");
});
