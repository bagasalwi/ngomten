import { afterEach, describe, expect, test } from "bun:test";
import { captionEngine, renderStructuredCaption, sanitizeStructuredCaption } from "../packages/caption-engine/src";
import { bestOfThreeCaption } from "../apps/worker/src/caption-generation";

/**
 * A content's first caption is written like "Buat 3 pilihan" and the option that fits the content
 * best is kept (pickBestVariant: an AI judge, else the fewest fact warnings).
 */

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const structured = (headline: string) => {
  const caption = sanitizeStructuredCaption({ headline, hook: `${headline}: pembuka`, body: "Isi kabar.", engagement: "Bagaimana menurutmu?", hashtags: ["#anime", "#mokultur", "#kulturpop", "#update", "#berita"], copyright: [], disclaimer: "" } as any);
  return { ...caption, renderedCaption: renderStructuredCaption(caption as any) };
};
const option = (headline: string, warnings: Array<{ field: string; code: string }> = []) => ({ angle: headline, caption: structured(headline), warnings, provenance: {}, copyrightSuggestions: [] });
const input = { context: "Bocchi the Rock! dapat movie baru 2027 tentang Seika dan Nijika.", useAI: true, aiConfig: { apiKey: "test-key", apiBase: "https://ai.example.invalid/v1", model: "m" } } as any;
const chat = (content: string, status = 200) => { globalThis.fetch = (async () => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status })) as any; };

describe("pickBestVariant", () => {
  test("keeps the option the AI names, with its reason", async () => {
    chat('{"pilihan": 3, "alasan": "Paling setia pada sumber dan pembukanya kuat."}');
    const pick = await captionEngine.pickBestVariant(input, [option("A"), option("B"), option("C")]);
    expect(pick).toEqual({ index: 2, reason: "Paling setia pada sumber dan pembukanya kuat.", usedAI: true });
  });

  test("ends a long reason at a word", async () => {
    chat(JSON.stringify({ pilihan: 1, alasan: "kata ".repeat(80).trim() }));
    const { reason } = await captionEngine.pickBestVariant(input, [option("A"), option("B")]);
    expect(reason.length).toBeLessThanOrEqual(221);
    expect(reason.endsWith("kata…")).toBe(true);
  });

  test("reads a thinking model's answer and a bare number", async () => {
    chat("<think>membandingkan…</think> Pilihan 2 paling cocok.");
    expect((await captionEngine.pickBestVariant(input, [option("A"), option("B")])).index).toBe(1);
  });

  test("without a usable answer, the option with the fewest fact warnings", async () => {
    const options = [option("A", [{ field: "studio", code: "unverified" }]), option("B"), option("C", [{ field: "release", code: "unverified" }])];
    chat('{"pilihan": 9}');
    expect(await captionEngine.pickBestVariant(input, options)).toMatchObject({ index: 1, usedAI: false });
    chat("", 500);
    expect((await captionEngine.pickBestVariant(input, options)).index).toBe(1);
    expect((await captionEngine.pickBestVariant({ ...input, aiConfig: { apiKey: "" } }, options)).usedAI).toBe(false);
    expect(await captionEngine.pickBestVariant(input, [option("A")])).toEqual({ index: 0, reason: "", usedAI: false });
  });
});

describe("bestOfThreeCaption", () => {
  const report = (usedAI: boolean, count = 3) => ({ usedAI, facts: {}, variants: Array.from({ length: count }, (_, i) => option(`Opsi ${i + 1}`)) }) as any;

  test("asks for three options in the remembered style and keeps the picked one", async () => {
    let asked: any;
    const result = await bestOfThreeCaption(input, { tones: ["santai"], length: "singkat", notes: "Sapa pembaca" } as any, {
      generate: async (value, options) => { asked = { value, options }; return report(true); },
      pick: async () => ({ index: 1, reason: "Paling pas.", usedAI: true }),
    });
    expect(asked.options).toMatchObject({ count: 3, style: { tones: ["santai"], length: "singkat" } });
    expect(asked.value.customNotes).toBe("Sapa pembaca");
    expect(result.chosenIndex).toBe(1);
    expect(result.variants).toHaveLength(3);
    expect(result.pick).toEqual({ index: 1, reason: "Paling pas.", usedAI: true });
  });

  test("without an AI answer: the template caption, no pick", async () => {
    let picked = false;
    const result = await bestOfThreeCaption(input, { tones: [], length: "", notes: "" } as any, {
      generate: async () => report(false, 1),
      pick: async () => { picked = true; return { index: 0, reason: "", usedAI: true }; },
    });
    expect(picked).toBe(false);
    expect(result.chosenIndex).toBe(0);
    expect(result.report.usedAI).toBe(false);
  });

  test("a pick out of range keeps the first option", async () => {
    const result = await bestOfThreeCaption(input, { tones: [], length: "", notes: "" } as any, { generate: async () => report(true), pick: async () => ({ index: 7, reason: "", usedAI: true }) });
    expect(result.chosenIndex).toBe(0);
  });
});
