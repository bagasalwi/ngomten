import { describe, expect, test } from "bun:test";
import { addLocalRomaji, isJapaneseLine, romanizeJapanese, romanizeJapaneseParts } from "../packages/lyrics/src/romaji";
import { addRomanizationAndTranslation } from "../packages/lyrics/src/translate";

describe("local Japanese romaji", () => {
  test("Hepburn with particles as pronounced and verb endings attached", async () => {
    const cases: Record<string, string> = {
      "この世界は非現実": "Kono sekai wa higenjitsu",
      "ただ刷り込まれたビジョン": "Tada surikomareta bijon",
      "マイノリティでいい": "Mainoriti de ii",
      "Hello 世界へ行こう!": "Hello sekai e ikou!",
      "夢を見て、走り出す。": "Yume o mite, hashiridasu.",
      "パーティーでフォトを撮った": "Paatii de foto o totta",
      "ちょっと待って": "Chotto matte",
      "コーヒーを飲もう": "Koohii o nomou",
    };
    for (const [text, expected] of Object.entries(cases)) expect(await romanizeJapanese(text)).toBe(expected);
  });

  test("only Japanese lines; Chinese and Korean are left to other paths", () => {
    expect(isJapaneseLine("この世界は非現実", "ja")).toBe(true);
    expect(isJapaneseLine("我爱你", "zh")).toBe(false);
    expect(isJapaneseLine("사랑해", "ko")).toBe(false);
    expect(isJapaneseLine("Hello world")).toBe(false);
    expect(isJapaneseLine("君の名前", undefined)).toBe(true);
  });

  test("keeps romaji the user typed and fills the rest", async () => {
    const lines = [{ start: 0, end: 1, text: "この世界は非現実", romanized: "ketik sendiri" }, { start: 1, end: 2, text: "マイノリティでいい" }, { start: 2, end: 3, text: "Hello" }];
    const out = await addLocalRomaji(lines, "ja");
    expect(out[0].romanized).toBe("ketik sendiri");
    expect(out[1].romanized).toBe("Mainoriti de ii");
    expect(out[2].romanized).toBeUndefined();
  });

  test("romaji arrives even when the AI declines to translate", async () => {
    const declined = async () => new Response(JSON.stringify({ choices: [{ message: { content: "Maaf, aku tidak bisa menerjemahkan lirik ini." } }] }), { status: 200 });
    const lines = [{ start: 0, end: 1, text: "この世界は非現実" }];
    const out = await addRomanizationAndTranslation(lines, { title: "Fatima", language: "ja" }, { ai: { apiBase: "https://ai.invalid/v1", apiKey: "k", model: "m" } as any, fetch: declined as any });
    expect(out[0].romanized).toBe("Kono sekai wa higenjitsu");
    expect(out[0].translation).toBeUndefined();
  });

  test("romaji parts pair each romaji word with the text it reads, for karaoke", async () => {
    for (const text of ["この世界は非現実", "ただ刷り込まれたビジョン", "Hello 世界へ行こう!", "夢を見て、走り出す。", "「さよなら」だけだった", "A・B・C君", "その一言で全てが分かった"]) {
      const { romanized, parts } = await romanizeJapaneseParts(text);
      expect(romanized).toBe(await romanizeJapanese(text));
      expect(parts.map((part) => part.text).join("")).toBe(text);
      expect(parts.map((part) => part.romanized).join(" ")).toBe(romanized);
    }
    expect((await romanizeJapaneseParts("ただ刷り込まれたビジョン")).parts).toEqual([
      { text: "ただ", romanized: "Tada" }, { text: "刷り込まれた", romanized: "surikomareta" }, { text: "ビジョン", romanized: "bijon" },
    ]);
    expect((await romanizeJapaneseParts("Hello 世界へ行こう!")).parts.at(-1)).toEqual({ text: "行こう!", romanized: "ikou!" });
  });

  test("lines get parts with their romaji; older lines with the same romaji get parts on request, typed romaji never", async () => {
    const lines = [
      { start: 0, end: 1, text: "この世界は非現実" },
      { start: 1, end: 2, text: "マイノリティでいい", romanized: "Mainoriti de ii" },
      { start: 2, end: 3, text: "ただ刷り込まれたビジョン", romanized: "tada surikomareta vision" },
    ];
    const out = await addLocalRomaji(lines, "ja", { attachParts: true });
    expect(out[0].romanizedParts?.map((part) => part.romanized)).toEqual(["Kono", "sekai", "wa", "higenjitsu"]);
    expect(out[1].romanized).toBe("Mainoriti de ii");
    expect(out[1].romanizedParts?.map((part) => part.text)).toEqual(["マイノリティ", "で", "いい"]);
    expect(out[2]).toEqual(lines[2]);
    // Without attachParts, lines that already have romaji are left exactly as they are.
    expect((await addLocalRomaji(lines, "ja"))[1]).toEqual(lines[1]);
  });
});
