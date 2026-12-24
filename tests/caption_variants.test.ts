import { afterEach, describe, expect, it } from "bun:test";
import {
  buildVariantsInstruction,
  captionEngine,
  renderStructuredCaption,
  splitCaptionVariants,
  VARIANT_ANGLES,
} from "../packages/caption-engine/src";
import { MOKULTUR_CAPTION, MOKULTUR_DISCLAIMER } from "./helpers/mokultur-caption";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const AI = { apiBase: "https://ai.test/v1", apiKey: "test-key", model: "test-model", webSearch: false };

/** One caption in the Mokultur output format. */
const caption = (headline: string, hook: string, studio = "Madhouse", tags = "#perfectblue #satoshikon #anime #filmanime #mokultur") => [
  `## ${headline}`,
  hook,
  "Film ini membedah tekanan menjadi idola dan identitas yang retak di depan kamera.",
  "Anime/Film: Perfect Blue\nStudio: " + studio + "\nGenre/Status: Psychological Thriller\nRelease: 1997",
  "Adegan mana yang paling membekas buatmu?",
  "© 1997 Satoshi Kon / Madhouse / Rex Entertainment",
  MOKULTUR_DISCLAIMER,
  tags,
].join("\n\n");

const THREE = [
  "=== PILIHAN 1: Langsung ke inti ===",
  caption("Perfect Blue Kembali ke Bioskop", "Perfect Blue tayang lagi di bioskop Indonesia bulan depan."),
  "=== PILIHAN 2: Cerita & suasana ===",
  caption("Mimpi Buruk Seorang Idola", "Bayangkan cermin yang membalas tatapanmu dengan wajah orang lain.", "Studio Ghibli"),
  "=== PILIHAN 3: Pemantik diskusi ===",
  caption("Masih Relevankah Perfect Blue?", "Apakah ketakutan Mima justru lebih nyata di era media sosial?"),
].join("\n\n");

function mockChat(reply: string, sink: any[]) {
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.endsWith("/chat/completions")) {
      sink.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify({ choices: [{ message: { content: reply } }] }), { status: 200 });
    }
    // Jikan, search: nothing found (no network in tests).
    return new Response(JSON.stringify({ data: [], results: [] }), { status: 200 });
  }) as typeof fetch;
}

describe("bold parts of a title", () => {
  it("reach the option beside its plain title; the caption's text stays plain", async () => {
    mockChat(THREE.replace("## Perfect Blue Kembali ke Bioskop", "## **Perfect Blue** Kembali ke Bioskop"), []);
    const report = await captionEngine.generateVariants({ context: "Perfect Blue tayang lagi", useAI: true, aiConfig: AI, profile: MOKULTUR_CAPTION }, { count: 3 });
    expect(report.variants[0].caption).toMatchObject({ headline: "Perfect Blue Kembali ke Bioskop", headlineMarked: "**Perfect Blue** Kembali ke Bioskop" });
    expect(report.variants[0].caption.renderedCaption).not.toContain("**");
    expect(report.variants[1].caption).not.toHaveProperty("headlineMarked");
  });
});

describe("splitCaptionVariants", () => {
  it("splits on marker lines and keeps the named angles", () => {
    const parts = splitCaptionVariants(THREE);
    expect(parts.map((part) => part.angle)).toEqual(["Langsung ke inti", "Cerita & suasana", "Pemantik diskusi"]);
    expect(parts[1].text.startsWith("## Mimpi Buruk Seorang Idola")).toBe(true);
    expect(parts.every((part) => !part.text.includes("PILIHAN"))).toBe(true);
  });

  it("reads bold, heading and bare markers; drops thinking and a preamble", () => {
    const raw = `<think>plan</think>Berikut tiga pilihan:\n\n**Pilihan 1 – Lugas**\n${caption("A", "Satu.")}\n\n### PILIHAN 2\n${caption("B", "Dua.")}\n\nPilihan 3:\n${caption("C", "Tiga.")}`;
    const parts = splitCaptionVariants(raw);
    expect(parts).toHaveLength(3);
    expect(parts[0].angle).toBe("Lugas");
    // No angle named: the one asked for.
    expect(parts[1].angle).toBe(VARIANT_ANGLES[1].label);
    expect(parts[0].text).not.toContain("Berikut");
  });

  it("an echoed placeholder angle falls back to the asked angle", () => {
    const raw = `=== PILIHAN 1: [sudut, maksimal 4 kata] ===\n${caption("A", "Satu.")}\n=== PILIHAN 2: Santai ===\n${caption("B", "Dua.")}`;
    expect(splitCaptionVariants(raw).map((part) => part.angle)).toEqual([VARIANT_ANGLES[0].label, "Santai"]);
  });

  it("without markers, each ## headline starts an option; a single caption stays one", () => {
    const raw = [caption("A", "Satu."), caption("B", "Dua.")].join("\n\n");
    expect(splitCaptionVariants(raw).map((part) => part.text.split("\n")[0])).toEqual(["## A", "## B"]);
    expect(splitCaptionVariants(caption("A", "Satu."))).toHaveLength(1);
    expect(splitCaptionVariants("")).toEqual([]);
  });

  it("a headline that starts with 'Pilihan' is not a marker", () => {
    const raw = caption("Pilihan 3 Anime Terbaik Musim Ini", "Tiga judul yang layak ditonton.");
    const parts = splitCaptionVariants(raw);
    expect(parts).toHaveLength(1);
    expect(parts[0].text.startsWith("## Pilihan 3 Anime")).toBe(true);
  });

  it("never more than asked", () => {
    expect(splitCaptionVariants(`${THREE}\n\n=== PILIHAN 4: Lagi ===\n${caption("D", "Empat.")}`, 3)).toHaveLength(3);
  });
});

describe("captionEngine.generateVariants (AI mocked)", () => {
  it("three checked options from ONE AI call; facts enforced on each; stages in order", async () => {
    const bodies: any[] = [];
    mockChat(THREE, bodies);
    const stages: string[] = [];
    const report = await captionEngine.generateVariants(
      { ...MOKULTUR_CAPTION, context: "Perfect Blue tayang ulang", useAI: true, aiConfig: AI, customNotes: "Sebut tanggal tayang" },
      { style: { tones: ["santai"], length: "singkat", notes: "" }, onStage: (stage) => { stages.push(stage); } },
    );
    expect(bodies).toHaveLength(1);
    expect(stages).toEqual(["facts", "writing", "checking"]);
    expect(report.usedAI).toBe(true);
    expect(report.variants).toHaveLength(3);
    expect(report.variants.map((variant) => variant.caption.headline)).toEqual(["Perfect Blue Kembali ke Bioskop", "Mimpi Buruk Seorang Idola", "Masih Relevankah Perfect Blue?"]);
    // Perfect Blue is in the knowledge base: option 2's wrong studio is overridden like any caption.
    for (const variant of report.variants) {
      expect(variant.caption.metadata.studio).toBe("Madhouse");
      expect(variant.caption.hashtags).toHaveLength(5);
      expect(variant.caption.disclaimer).toBe(MOKULTUR_DISCLAIMER);
      expect(variant.caption.renderedCaption).toBe(renderStructuredCaption(variant.caption));
    }
    expect(report.variants[1].warnings.some((warning) => warning.code === "studio_overridden")).toBe(true);
    // The prompt asks for three options, with the style line and the notes.
    const user = bodies[0].messages[1].content as string;
    expect(user).toContain(buildVariantsInstruction(3));
    expect(user).toContain("Nada: santai dan akrab");
    expect(user).toContain("Panjang: singkat");
    expect(user).toContain("Sebut tanggal tayang");
    expect(bodies[0].max_tokens).toBeGreaterThanOrEqual(6144);
  });

  it("a single caption's prompt is unchanged (no options block, no style line)", async () => {
    const bodies: any[] = [];
    mockChat(caption("A", "Pembuka yang cukup panjang untuk caption."), bodies);
    await captionEngine.generateDetailed({ ...MOKULTUR_CAPTION, context: "Perfect Blue tayang ulang", useAI: true, aiConfig: AI });
    const user = bodies[0].messages[1].content as string;
    expect(user).not.toContain("PILIHAN");
    expect(user).not.toContain("Gaya untuk caption ini");
    expect(bodies[0].max_tokens).toBe(4096);
  });

  it("identical options are kept once; an answer without markers still gives its captions", async () => {
    const bodies: any[] = [];
    const same = caption("Sama", "Pembuka yang sama persis di dua pilihan.");
    mockChat(`=== PILIHAN 1: A ===\n${same}\n=== PILIHAN 2: B ===\n${same}`, bodies);
    const report = await captionEngine.generateVariants({ ...MOKULTUR_CAPTION, context: "Perfect Blue", useAI: true, aiConfig: AI });
    expect(report.variants).toHaveLength(1);
  });

  it("no AI answer: one template option, usedAI false (the panel says so)", async () => {
    globalThis.fetch = (async (input: any) => {
      const url = String(input);
      if (url.endsWith("/chat/completions")) return new Response("down", { status: 503 });
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as typeof fetch;
    const stages: string[] = [];
    const report = await captionEngine.generateVariants({ ...MOKULTUR_CAPTION, context: "Perfect Blue", useAI: true, aiConfig: AI }, { onStage: (stage) => { stages.push(stage); } });
    expect(report.usedAI).toBe(false);
    expect(report.variants).toHaveLength(1);
    expect(stages.at(-1)).toBe("checking");
    // 503 is a busy refusal: the run says the AI service is full, not that it did not answer.
    expect(report.aiFailure).toBe("busy");
  });

  it("busy main model: the backup model writes the options and is reported", async () => {
    const models: string[] = [];
    globalThis.fetch = (async (input: any, init?: any) => {
      if (String(input).endsWith("/chat/completions")) {
        const model = JSON.parse(String(init?.body)).model;
        models.push(model);
        if (model === AI.model) return new Response('{"error":{"message":"INSUFFICIENT_MODEL_CAPACITY"}}', { status: 429 });
        return new Response(JSON.stringify({ choices: [{ message: { content: THREE } }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as typeof fetch;
    const report = await captionEngine.generateVariants({ ...MOKULTUR_CAPTION, context: "Perfect Blue", useAI: true, aiConfig: { ...AI, fallbackModel: "backup-model" } });
    expect(models).toEqual([AI.model, "backup-model"]);
    expect(report.usedAI).toBe(true);
    expect(report.model).toBe("backup-model");
    expect(report.variants).toHaveLength(3);
  });
});
