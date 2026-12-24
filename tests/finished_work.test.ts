import { afterEach, describe, expect, test } from "bun:test";
import { captionEngine, learnFrom, type FinishedWork } from "../packages/caption-engine/src";
import { finishedWorks } from "../packages/content-engine/src/finished-work";
import { MOKULTUR_CAPTION } from "./helpers/mokultur-caption";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });
const day = (n: number) => new Date(Date.UTC(2026, 11, n));

describe("a finished content as one work", () => {
  const output = (id: string, contentId: string, type: string, config: unknown = {}) => ({ id, contentId, type, config, createdAt: day(5) });

  test("the reel's title, the AI's first title beside it, and the caption in use", () => {
    const works = finishedWorks({
      outputs: [output("o_img", "c1", "single"), output("o_vid", "c1", "video", { headline: " **Trailer Baru** Kagurabachi " })], slides: [{ outputId: "o_img", position: 0, content: { title: "Judul gambar" } }],
      captions: [
        { id: "cap_1", contentId: "c1", structured: { headline: "Momen Kagurabachi Bikin Penasaran" }, rendered: "Pertama", createdBy: "usr_auto" },
        { id: "cap_2", contentId: "c1", structured: JSON.stringify({ headline: "Lain", hook: "Dua kata.", body: "Lalu tiga kata." }), rendered: " Yang dipilih ", createdBy: "usr_1" },
      ],
      metadata: [{ contentId: "c1", key: "content_type", value: "reupload", createdAt: day(1) }, { contentId: "c1", key: "content_type", value: "news", createdAt: day(2) }, { contentId: "c1", key: "entity_type", value: "anime", createdAt: day(1) }],
    });
    expect(works).toEqual([{ contentId: "c1", type: "news", kind: "anime", proposed: "Momen Kagurabachi Bikin Penasaran", title: "**Trailer Baru** Kagurabachi", caption: "Yang dipilih", captionId: "cap_2", words: 5, chosen: true, at: day(5).toISOString() }]);
  });

  test("a carousel's title is its first page's; a caption left as it came is not a choice", () => {
    const [work] = finishedWorks({
      outputs: [output("o1", "c2", "carousel")], slides: [{ outputId: "o1", position: 1, content: { heading: "Halaman dua" } }, { outputId: "o1", position: 0, content: '{"title":"Halaman satu"}' }],
      captions: [{ id: "cap_3", contentId: "c2", structured: { headline: "Usulan" }, rendered: "Isi", createdBy: "usr_auto" }], metadata: [],
    });
    expect(work).toMatchObject({ type: null, title: "Halaman satu", proposed: "Usulan", chosen: false });
    expect(work).not.toHaveProperty("kind");
  });

  test("a caption a person wrote is no proposal of the AI, and a content without one has none", () => {
    const works = finishedWorks({ outputs: [output("o1", "c3", "video", { headline: "Judul saya sendiri" }), output("o2", "c4", "video", null)], slides: [], captions: [{ id: "x", contentId: "c3", structured: { headline: "Tulisan saya" }, rendered: "Isi", createdBy: "usr_1" }], metadata: [] });
    expect(works.map((work) => [work.proposed, work.title, work.caption])).toEqual([["", "Judul saya sendiri", "Isi"], ["", "", ""]]);
  });
});

describe("the prompt with finished work", () => {
  const AI = { apiBase: "https://ai.test/v1", apiKey: "test-key", model: "test-model", webSearch: false };
  const work = (n: number, extra: Partial<FinishedWork> = {}): FinishedWork => ({ contentId: `c${n}`, type: "news", proposed: `Momen Nomor ${n} Bikin Penasaran`, title: `**Kabar nomor ${n}** Rilis Hari Ini`, caption: `Caption nomor ${n}. ${"Isi yang cukup panjang untuk ditiru. ".repeat(3)}`, chosen: true, at: day(n).toISOString(), ...extra });
  const ask = async (learned: ReturnType<typeof learnFrom> | null) => {
    let prompt = "";
    globalThis.fetch = (async (input: any, init?: any) => {
      if (String(input instanceof Request ? input.url : input).endsWith("/chat/completions")) prompt = JSON.parse(String(init?.body)).messages[1].content;
      return new Response(JSON.stringify({ choices: [{ message: { content: "## Judul\n\nIsi." } }], data: [], results: [] }), { status: 200 });
    }) as typeof fetch;
    await captionEngine.generateVariants({ context: "Trailer baru dirilis", useAI: true, aiConfig: AI, profile: MOKULTUR_CAPTION, learned, typePreset: { id: "news", label: "Berita", headline: "Pola.", caption: "Aturan.", requiresOrigin: false } }, { count: 3 });
    return prompt;
  };

  test("shows the titles after the type's pattern, and three captions as the voice", async () => {
    const prompt = await ask(learnFrom([1, 2, 3, 4].map((n) => work(n))));
    expect(prompt.indexOf("Tipe konten: Berita.")).toBeLessThan(prompt.indexOf("Judul yang akhirnya dipakai redaksi ini"));
    expect(prompt).toContain('"Momen Nomor 4 Bikin Penasaran" => "**Kabar nomor 4** Rilis Hari Ini"');
    expect(prompt.match(/--- Contoh \d/g)).toHaveLength(3);
  });

  test("a finished title or caption that breaks an editorial ban teaches nothing", async () => {
    const prompt = await ask(learnFrom([1, 2, 3].map((n) => work(n)).concat(work(9, { title: "**Akun X @orang** Mengunggah Trailer", caption: `Akun X @orang mengunggah video ini. ${"Isi panjang. ".repeat(8)}` }))));
    expect(prompt).not.toContain("@orang");
  });

  test("without finished work the prompt is what it was", async () => {
    const before = await ask(null);
    expect(before).not.toContain("Judul yang akhirnya dipakai");
    expect(before).not.toContain("--- Contoh");
    expect(await ask({ titles: [], captions: [] })).toBe(before);
  });
});
