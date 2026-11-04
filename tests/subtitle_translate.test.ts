import { describe, expect, it } from "bun:test";
import { buildSubtitleTranslateMessages, parseSubtitleTranslation, translateSubtitleLines } from "../apps/web/src/lib/server/subtitle-translate";

/** "Buat CC Indonesia": the speech lines translated in batches, timings kept, missing answers keep the line. */
describe("subtitle translation", () => {
  it("asks for numbered lines and reads them back by number", () => {
    const [, user] = buildSubtitleTranslateMessages([{ i: 1, text: "I lost Wanda." }, { i: 2, text: "God." }], "en");
    expect(user.content).toContain('1: "I lost Wanda."');
    expect(user.content).toContain("bahasa asal: en");
    const parsed = parseSubtitleTranslation('ok {"lines":[{"i":1,"t":"Aku kehilangan Wanda."},{"i":2,"t":"  Tuhan.  "},{"i":"x","t":"?"}]}');
    expect([...parsed.entries()]).toEqual([[1, "Aku kehilangan Wanda."], [2, "Tuhan."]]);
    expect(parseSubtitleTranslation("maaf").size).toBe(0);
  });

  it("translates in batches of 40, keeps timings and words, keeps a line the model skipped", async () => {
    const lines = Array.from({ length: 45 }, (_, i) => ({ start: i, end: i + 1, text: `Line ${i + 1}`, words: [{ start: i, end: i + 1, text: `Line` }] }));
    const calls: number[] = [];
    const chat = async (messages: any[]) => {
      const numbers = [...messages[1].content.matchAll(/^(\d+): /gm)].map((m) => Number(m[1]));
      calls.push(numbers.length);
      return JSON.stringify({ lines: numbers.filter((n) => n !== 3).map((n) => ({ i: n, t: `Baris ${n}` })) });
    };
    const result = await translateSubtitleLines(lines as any, chat, "en");
    expect(calls).toEqual([40, 5]);
    expect(result.translated).toBe(44);
    expect(result.lines[0]).toMatchObject({ start: 0, end: 1, text: "Baris 1", original: "Line 1", words: [{ text: "Line" }] });
    expect(result.lines[2]).toMatchObject({ text: "Line 3" });
    expect(result.lines[2]).not.toHaveProperty("original");
    expect(result.lines[44].text).toBe("Baris 45");
  });
});
