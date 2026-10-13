import { describe, expect, test } from "bun:test";
import { addLocalRomaji, isJapaneseLine, romanizeJapanese } from "../packages/lyrics/src/romaji";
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
});
