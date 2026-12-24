import { afterEach, describe, expect, test } from "bun:test";
import { captionEngine, repairedSentence } from "../packages/caption-engine/src";
import { parseClaimCheck } from "../packages/caption-engine/src/claim-check";

/**
 * The fact check's answer. It was JSON, and a sentence with a title in quotes ("The World She
 * Loves") broke it: the whole check failed and every unproven sentence went through unmarked.
 */
const A = 'Versi 7.3 "The World She Loves" rilis 16 Desember dan dimainkan 3 juta orang.', B = "Komunitas terbelah soal video ini.";

describe("the answer, a line per sentence", () => {
  test("option, sentence and what stays of it; quotes do not matter", () => {
    expect(parseClaimCheck(`1 ||| ${A} ||| Versi 7.3 "The World She Loves" rilis 16 Desember.\n3 ||| ${B} |||\n3 ||| Satu kalimat lagi.`, 3)).toEqual([
      [{ sentence: A, repaired: 'Versi 7.3 "The World She Loves" rilis 16 Desember.' }], [], [{ sentence: B, repaired: "" }, { sentence: "Satu kalimat lagi.", repaired: "" }],
    ]);
  });

  test("a preamble, bullets, quotes around a sentence and an option that does not exist", () => {
    expect(parseClaimCheck(`Berikut hasilnya:\n- 1 ||| "${B}" ||| -\nPilihan 2 ||| (kosong) ||| \n9 ||| ${B} |||`, 2)).toEqual([[{ sentence: B, repaired: "" }], []]);
  });

  test("nothing unproven is an answer; no answer is not", () => {
    expect(parseClaimCheck("TIDAK ADA", 2)).toEqual([[], []]);
    expect(parseClaimCheck("Semua didukung sumber: tidak ada.", 1)).toEqual([[]]);
    for (const reply of ["", "Maaf, saya tidak bisa.", null]) expect(parseClaimCheck(reply, 2)).toBeNull();
  });

  test("JSON is still read, also from a model that prefers it", () => {
    expect(parseClaimCheck(JSON.stringify({ options: [{ option: 2, unsupported: [{ kalimat: B, perbaikan: "" }, "Kalimat lama."] }] }), 2)).toEqual([[], [{ sentence: B, repaired: "" }, { sentence: "Kalimat lama.", repaired: "" }]]);
    expect(parseClaimCheck('{"options":[{"option":1,"unsupported":["rusak "di tengah""]}]}', 1)).toBeNull();
  });
});

describe("what may stay of a sentence", () => {
  const Q = "Serial 12 episode ini digarap Shaft bersama sutradara Akiyuki Shinbo";

  test("the same sentence with less in it", () => {
    expect(repairedSentence(`${Q} dan ditonton 3 juta orang.`, Q)).toBe(`${Q}.`);
    // What a "belum" or a "lebih dari" spoke about goes together with it.
    expect(repairedSentence(`${Q}, tetapi belum diumumkan untuk Indonesia.`, `${Q}.`)).toBe(`${Q}.`);
    // A joining word may move to where the gap is.
    expect(repairedSentence("Serial ini digarap Shaft, ditulis Chica Umino, dan tayang di Netflix.", "Serial ini digarap Shaft dan ditulis Chica Umino.")).toBe("Serial ini digarap Shaft dan ditulis Chica Umino.");
    expect(repairedSentence("Gim ini terjual lebih dari 3 juta kopi dan digarap studio FromSoftware.", "Gim ini digarap studio FromSoftware.")).toBe("Gim ini digarap studio FromSoftware.");
  });

  test("never the opposite, or a guess turned into a fact", () => {
    const refused: Array<[string, string]> = [
      ["Film ini tidak tayang di bioskop Jepang dan berdurasi 107 menit.", "Film ini tayang di bioskop Jepang."],
      ["Musim ketiganya belum pernah diumumkan oleh studio Shaft sampai hari ini.", "Musim ketiganya diumumkan oleh studio Shaft."],
      ["Ia diduga mengira tombol samping itu tombol kamera ponsel barunya.", "Ia mengira tombol samping itu tombol kamera."],
      ["Kabarnya film ini tayang di Netflix pada Maret 2027 mendatang.", "Film ini tayang di Netflix pada Maret 2027."],
      ["Adegan ini disebut sebagai salah satu adaptasi terbaik oleh fans.", "Adegan ini adaptasi terbaik."],
      ["Gim ini terjual hampir 3 juta kopi di seluruh dunia sejak dirilis.", "Gim ini terjual 3 juta kopi di seluruh dunia."],
    ];
    for (const [sentence, repair] of refused) expect([sentence, repairedSentence(sentence, repair)]).toEqual([sentence, ""]);
  });

  test("never the same words in another order", () => {
    expect(repairedSentence("Shaft menggarap serial ini bersama sutradara Akiyuki Shinbo sejak 2016.", "Akiyuki Shinbo menggarap serial ini bersama sutradara Shaft.")).toBe("");
  });
});

describe("the check itself", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });
  const caption = { headline: "Judul", hook: A, body: B, engagement: "", metadata: {}, copyright: [], disclaimer: "", hashtags: [], renderedCaption: "" } as any;
  const input = { context: "Genshin", useAI: true, aiConfig: { apiBase: "https://ai.test/v1", apiKey: "k", model: "m" } } as any;
  const answer = (replies: string[]) => { let calls = 0; globalThis.fetch = (async () => new Response(JSON.stringify({ choices: [{ message: { content: replies[Math.min(calls++, replies.length - 1)] } }] }), { status: 200 })) as any; return () => calls; };

  test("keeps only sentences really in the option", async () => {
    answer([`1 ||| ${A} ||| Versi 7.3 "The World She Loves" rilis 16 Desember.\n1 ||| Kalimat yang tidak ada di sini. |||`]);
    expect(await captionEngine.findUnsupportedClaims(input, [{ caption }])).toEqual([[{ sentence: A, repaired: 'Versi 7.3 "The World She Loves" rilis 16 Desember.' }]]);
  });

  test("an answer that cannot be read is asked for once more, then given up", async () => {
    let calls = answer(["Maaf.", `1 ||| ${B} |||`]);
    expect(await captionEngine.findUnsupportedClaims(input, [{ caption }])).toEqual([[{ sentence: B, repaired: "" }]]);
    expect(calls()).toBe(2);
    calls = answer(["Maaf."]);
    expect(await captionEngine.findUnsupportedClaims(input, [{ caption }])).toBeNull();
    expect(calls()).toBe(2);
  });
});
