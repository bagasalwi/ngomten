import { describe, expect, test } from "bun:test";
import { captionLengthInstruction, formatLearnedTitlesForPrompt, learnFrom, learnedExamples, questionOpeners, type FinishedWork } from "../packages/caption-engine/src/learning";

/** What the desk made of the AI's drafts, as examples for the next one: finished titles and captions. */
let clock = 0;
const work = (extra: Partial<FinishedWork>): FinishedWork => ({
  contentId: `cnt_${++clock}`, type: "news", kind: "anime", proposed: "Momen Trailer Kagurabachi Bikin Penantian Terasa Panjang", title: "**Trailer Baru Kagurabachi** Dijadwalkan Tayang **April 2027**",
  caption: "Kagurabachi merilis trailer barunya, dan animenya dijadwalkan tayang April 2027 di Jepang.", chosen: true, at: new Date(Date.UTC(2026, 11, 1, 0, clock)).toISOString(), ...extra,
});

describe("learning from finished work", () => {
  test("titles a person had a hand in come first, newest first; the ones left as proposed fill up", () => {
    const left = work({ proposed: "Frieren Season 2 Tayang Januari", title: "Frieren Season 2 Tayang Januari" });
    const old = work({ title: "**Bleach** Rilis Teaser Baru" }), bolded = work({ proposed: "MAPPA Rilis Video Spesial", title: "**MAPPA Rilis** Video Spesial" }), newest = work({ title: "Karina **Ajari Chris Hemsworth** Menari" });
    expect(learnFrom([left, old, bolded, newest]).titles.map((item) => item.title)).toEqual([newest.title, bolded.title, old.title, left.title]);
  });

  test("nothing is learned from an empty, a one-word or a sample title", () => {
    expect(learnFrom([work({ title: "" }), work({ title: "Frieren" }), work({ title: "JUDUL BERITA UTAMA" })]).titles).toEqual([]);
  });

  test("captions a person picked or edited come first; short ones teach nothing", () => {
    const left = work({ chosen: false, caption: `Dibiarkan. ${"Isi caption yang cukup panjang. ".repeat(4)}` }), picked = work({ caption: `Dipilih. ${"Isi caption yang cukup panjang. ".repeat(4)}` });
    const learned = learnFrom([picked, left, work({ caption: "Pendek." })]);
    expect(learned.captions.map((item) => item.caption.split(".")[0])).toEqual(["Dipilih", "Dibiarkan"]);
    expect(learned.captions[0]).toMatchObject({ type: "news", kind: "anime" });
  });
});

describe("the title block of the prompt", () => {
  const titles = [
    work({ title: "**Trailer Baru Kagurabachi** Dijadwalkan Tayang **April 2027**" }), work({ proposed: "MAPPA Rilis Video", title: "**MAPPA Rilis** Video" }),
    work({ type: "reupload", proposed: "Momen Darwin Tewas Bikin Geleng-Geleng", title: "Darwin, **Mutan Yang Bisa Beradaptasi**, Justru Tewas Pertama" }),
  ];

  test("shows finished titles, and what became of a rewritten proposal", () => {
    const block = formatLearnedTitlesForPrompt(learnFrom(titles), "reupload", "film");
    // The same Tipe konten first.
    expect(block.indexOf("Darwin, **Mutan")).toBeLessThan(block.indexOf("**Trailer Baru Kagurabachi**"));
    expect(block).toContain('"Momen Darwin Tewas Bikin Geleng-Geleng" => "Darwin, **Mutan Yang Bisa Beradaptasi**, Justru Tewas Pertama"');
    // Only made bold: the words were fine, so it is no rewrite.
    expect(block).not.toContain('"MAPPA Rilis Video" =>');
    expect(block).toContain("JANGAN menyalin");
    expect(block).toContain("**…**");
  });

  test("asks for the length and the bold parts the desk uses", () => {
    const long = (n: number) => work({ title: `**Judul nomor ${n}** ${"kata ".repeat(17).trim()}` });
    expect(formatLearnedTitlesForPrompt(learnFrom([long(1), long(2), long(3)]), "news", null)).toContain("sekitar 100 karakter");
    const plain = (n: number) => work({ proposed: "Usulan lama sekali", title: `Judul nomor ${n} tanpa tebal` });
    expect(formatLearnedTitlesForPrompt(learnFrom([plain(1), plain(2), plain(3)]), "news", null)).not.toContain("**…**");
  });

  test("says nothing before there are three finished titles", () => {
    expect(formatLearnedTitlesForPrompt(learnFrom(titles.slice(0, 2)), "news", null)).toBe("");
    expect(formatLearnedTitlesForPrompt(null, "news", null)).toBe("");
  });

  test("a title that breaks an editorial ban is no example", () => {
    const breaking = work({ title: "**Akun X @orang** Mengunggah Video Baru" });
    expect(formatLearnedTitlesForPrompt(learnFrom([...titles, breaking]), "news", null, (title) => !title.includes("@"))).not.toContain("@orang");
  });
});

test("the usual length of a finished caption, once enough of them were chosen by a person", () => {
  const long = (words: number, chosen = true) => work({ words, chosen });
  const learned = learnFrom([...[60, 64, 70, 72, 74, 76, 78, 80, 90, 140].map((words) => long(words)), long(300, false), long(3)]);
  expect(learned.words).toBe(80);
  expect(captionLengthInstruction(learned)).toContain("sekitar 80 kata");
  expect([learnFrom([long(70)]).words, captionLengthInstruction(learnFrom([long(70)])), captionLengthInstruction(null)]).toEqual([null, "", ""]);
});

test("how often the desk opens with a question, once there are enough captions to say", () => {
  const caption = (opening: string) => work({ caption: `${opening} ${"Isi yang cukup panjang untuk ditiru. ".repeat(3)}` });
  const learned = learnFrom([...Array.from({ length: 7 }, () => caption("Kagurabachi merilis trailer. Sudah nonton?")), ...Array.from({ length: 3 }, () => caption("Masih ingat Hyrule? Kini ada filmnya."))]);
  expect(questionOpeners(learned)).toBe(3);
  expect([questionOpeners(learnFrom([caption("Apa?")])), questionOpeners(null)]).toEqual([null, null]);
});

describe("caption examples", () => {
  const approved = { id: "ex_1", type: "news" as const, headline: "Contoh", caption: "Caption yang ditandai bagus.", addedAt: "2026-11-01T00:00:00Z" };
  const learned = learnFrom([1, 2, 3, 4].map((n) => work({ caption: `Caption ${n}. ${"Isi yang cukup panjang untuk ditiru. ".repeat(3)}` })));

  test("the ones marked good stay first; finished captions fill up to three", () => {
    expect(learnedExamples([approved], learned, "news", "anime").map((item) => item.caption.slice(0, 9))).toEqual(["Caption y", "Caption 4", "Caption 3"]);
    expect(learnedExamples([], learned, "news", "anime")).toHaveLength(3);
    expect(learnedExamples([approved], null, "news", "anime")).toEqual([approved]);
  });
});
