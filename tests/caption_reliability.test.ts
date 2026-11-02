import { describe, expect, test } from "bun:test";
import { captionEngine, CAPTION_GENERATION_ATTEMPTS, CAPTION_RETRY_DELAYS_MS, echoesNote, stripNoteEcho, withoutNoteEcho } from "../packages/caption-engine/src";
import { isPlaceholderCaption, isPlaceholderHeadline, isPlaceholderSource, readinessIssues } from "../packages/shared/src/placeholders";
import { isReplaceableHeadline } from "../packages/content-engine/src/caption-sync";
import { outputNeedsHeadline, publishReadiness, renderReadiness } from "../apps/web/src/lib/output-readiness";
import { formatEta, generationDetails } from "../apps/web/src/lib/caption-generation";
import { MOKULTUR_CAPTION_PROFILE } from "./helpers/mokultur-caption";

/**
 * Spec 2 Nov 2026 (P0-1, P0-2, P0-3): a caption run retries by itself and says why it failed,
 * "Batal" wins over a try still writing, the first caption applies itself after a retry; style
 * notes never reach the caption; sample text never passes as final (Render / Publikasikan).
 */

const mods = { worker: await import("../apps/worker/src/caption-generation") };

const THREE = [1, 2, 3].map((n) => `=== PILIHAN ${n}: Sudut ${n} ===
HEADLINE: Judul ${n}
HOOK:
Pembuka pilihan ${n}.
BODY:
Isi pilihan ${n}.
METADATA:
Anime/Film: Perfect Blue
Studio: Madhouse
Genre/Status: Psychological thriller
Release: 1997
ENGAGEMENT:
Bagaimana menurutmu?
HASHTAGS:
#perfectblue #anime #mokultur #kulturpop #film`).join("\n\n");

function deps(overrides: Record<string, any> = {}, generationOverrides: Record<string, any> = {}) {
  const patches: any[] = [];
  const retries: Array<{ id: string; at: Date }> = [];
  const applied: string[] = [];
  const generation = { id: "capgen_1", contentId: "cnt_1", status: "queued", input: { context: "Perfect Blue tayang ulang", style: { tones: [], length: "", notes: "" } }, report: null, createdBy: "usr_editor", ...generationOverrides };
  return {
    patches, retries, applied,
    deps: {
      load: async () => ({ generation, content: { id: "cnt_1", title: "Perfect Blue", context: "Perfect Blue tayang ulang", sourceText: null, workspaceId: "ws_mokultur" }, workspaceSlug: "mokultur", profile: MOKULTUR_CAPTION_PROFILE, profileRow: null, storedFacts: {} }),
      update: async (_id: string, patch: any) => { patches.push(patch); },
      finish: async (_id: string, patch: any) => { patches.push({ final: true, ...patch }); return true; },
      retry: async (id: string, at: Date) => { retries.push({ id, at }); },
      apply: async (id: string) => { applied.push(id); return true; },
      aiConfig: async () => ({ provider: "custom", apiBaseUrl: "https://ai.test/v1", apiKey: "k", model: "m", webSearch: false }),
      generate: async () => ({ usedAI: false, aiFailure: "busy", aiStatus: 429, variants: [{ angle: "", caption: { headline: "karya ini: x" }, warnings: [], provenance: {}, copyrightSuggestions: [] }], facts: {}, tags: [], category: "" }),
      ...overrides,
    },
  };
}

describe("worker: retries, failure causes, Batal, the first caption", () => {
  test("no AI answer on try 1: back in the queue (stage retry) 20 s later, no template options", async () => {
    const { patches, retries, deps: injected } = deps();
    const before = Date.now();
    expect(await mods.worker.runCaptionGeneration("capgen_1", injected)).toBe("done");
    const last = patches.at(-1);
    expect(last).toMatchObject({ final: true, status: "queued", stage: "retry", error: null, report: { attempts: 2, lastFailure: "busy", lastStatus: 429 } });
    expect(patches.some((patch) => patch.status === "ready")).toBe(false);
    expect(retries).toHaveLength(1);
    const wait = retries[0].at.getTime() - before;
    expect(wait).toBeGreaterThanOrEqual(CAPTION_RETRY_DELAYS_MS[0] - 50);
    expect(wait).toBeLessThan(CAPTION_RETRY_DELAYS_MS[0] + 2000);
  });

  test("try 2 waits 60 s; try 3 fails with the cause and the number of tries", async () => {
    const second = deps({}, { report: { attempts: 2 } });
    const before = Date.now();
    await mods.worker.runCaptionGeneration("capgen_1", second.deps);
    expect(second.retries[0].at.getTime() - before).toBeGreaterThanOrEqual(CAPTION_RETRY_DELAYS_MS[1] - 50);
    expect(second.patches.at(-1)).toMatchObject({ report: { attempts: 3 } });

    const third = deps({}, { report: { attempts: CAPTION_GENERATION_ATTEMPTS } });
    await mods.worker.runCaptionGeneration("capgen_1", third.deps);
    expect(third.retries).toHaveLength(0);
    expect(third.patches.at(-1)).toMatchObject({ final: true, status: "failed", stage: null });
    expect(third.patches.at(-1).error).toBe(`${mods.worker.CAPTION_AI_BUSY} Sudah dicoba 3 kali.`);
  });

  test("each cause in words; a 4xx (a bad key) is not retried", async () => {
    expect(mods.worker.captionFailureMessage("timeout", undefined, 1)).toBe(mods.worker.CAPTION_AI_TIMEOUT);
    expect(mods.worker.captionFailureMessage("empty", undefined, 3)).toContain("tidak bisa dibaca");
    expect(mods.worker.captionFailureMessage("error", 401, 1)).toContain("HTTP 401");
    expect(mods.worker.captionFailureMessage(undefined, undefined, 1)).toBe(mods.worker.CAPTION_AI_NO_ANSWER);
    expect(mods.worker.retryableFailure("error", 401)).toBe(false);
    expect(mods.worker.retryableFailure("error", 502)).toBe(true);
    expect(mods.worker.retryableFailure("timeout")).toBe(true);
    const refused = deps({ generate: async () => ({ usedAI: false, aiFailure: "error", aiStatus: 401, variants: [], facts: {}, tags: [], category: "" }) });
    await mods.worker.runCaptionGeneration("capgen_1", refused.deps);
    expect(refused.retries).toHaveLength(0);
    expect(refused.patches.at(-1).error).toContain("HTTP 401");
  });

  test("Batal while a try writes: nothing is written after it, no retry, nothing applied", async () => {
    const cancelled = deps({ finish: async (_id: string, patch: any) => { cancelled.patches.push({ refused: true, ...patch }); return false; } }, { createdBy: "usr_auto" });
    await mods.worker.runCaptionGeneration("capgen_1", cancelled.deps);
    expect(cancelled.retries).toHaveLength(0);
    const answered = deps({ finish: async () => false, generate: () => captionEngine.generateVariants({ context: "x", useAI: false } as any, {}).then((report) => ({ ...report, usedAI: true })) }, { createdBy: "usr_auto" });
    await mods.worker.runCaptionGeneration("capgen_1", answered.deps);
    expect(answered.applied).toHaveLength(0);
  });

  test("Batal before the try starts: it never runs, no AI call", async () => {
    let called = false;
    const early = deps({ finish: async () => false, generate: async () => { called = true; return {} as any; } });
    expect(await mods.worker.runCaptionGeneration("capgen_1", early.deps)).toBe("skipped");
    expect(called).toBe(false);
  });

  test("the first caption (usr_auto) applies its best option when ready; a person's run does not", async () => {
    const ok = async () => ({ usedAI: true, variants: [1, 2, 3].map((n) => ({ angle: `Sudut ${n}`, caption: { headline: `Judul ${n}`, hook: "", body: `Isi ${n}`, metadata: { title: "Perfect Blue", studio: "", genreStatus: "", release: "" }, engagement: "", copyright: [], disclaimer: "", hashtags: [], renderedCaption: `Isi ${n}` }, warnings: [], provenance: {}, copyrightSuggestions: [] })), facts: {}, tags: [], category: "" });
    const auto = deps({ generate: ok }, { createdBy: "usr_auto", report: { attempts: 2 } });
    await mods.worker.runCaptionGeneration("capgen_1", auto.deps);
    expect(auto.patches.at(-1)).toMatchObject({ final: true, status: "ready", report: { attempts: 2 } });
    expect(auto.applied).toEqual(["capgen_1"]);
    const person = deps({ generate: ok });
    await mods.worker.runCaptionGeneration("capgen_1", person.deps);
    expect(person.applied).toHaveLength(0);
  });
});

describe("style notes never reach the caption", () => {
  const notes = "Tulis dengan gaya santai tapi kritis, soroti pro-kontra di komunitas.";

  test("labelled notes and repeated notes are taken out; other text stays", () => {
    expect(echoesNote("Catatan kurasi: Tulis dengan gaya santai.", [])).toBe(true);
    expect(echoesNote("Fans terbelah soal adaptasi ini.", [notes])).toBe(false);
    expect(echoesNote("Ya, tulis dengan gaya santai tapi kritis, soroti pro-kontra di komunitas ini.", [notes])).toBe(true);
    const body = `Catatan kurasi: ${notes}\n\nAdaptasi ini dipuji karena animasinya. Tulis dengan gaya santai tapi kritis, soroti pro-kontra di komunitas. Rilis Desember.`;
    expect(stripNoteEcho(body, [notes])).toBe("Adaptasi ini dipuji karena animasinya. Rilis Desember.");
    const { caption, changed } = withoutNoteEcho({ headline: "Judul", hook: "Pembuka.", body, engagement: "Setuju?" }, [notes]);
    expect(changed).toBe(true);
    expect(caption.body).not.toContain("Catatan");
    expect(withoutNoteEcho({ headline: "Judul", hook: "Pembuka.", body: "Isi.", engagement: "?" }, [notes]).changed).toBe(false);
  });

  test("an AI answer that copies the notes comes out without them; the prompt calls them instructions", async () => {
    const realFetch = globalThis.fetch;
    const bodies: any[] = [];
    globalThis.fetch = (async (input: any, init?: any) => {
      if (String(input).endsWith("/chat/completions")) {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ choices: [{ message: { content: THREE.replace("Isi pilihan 2.", `Isi pilihan 2.\nCatatan kurasi: ${notes}`) } }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as typeof fetch;
    try {
      const report = await captionEngine.generateVariants({ context: "Perfect Blue tayang ulang", customNotes: notes, useAI: true, profile: MOKULTUR_CAPTION_PROFILE, aiConfig: { apiBase: "https://ai.test/v1", apiKey: "k", model: "m", webSearch: false } } as any, { count: 3 });
      expect(report.usedAI).toBe(true);
      for (const variant of report.variants) expect(variant.caption.renderedCaption).not.toContain("Catatan kurasi");
      expect(bodies[0].messages[1].content).toContain("JANGAN disalin");
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("the template caption no longer pastes the notes", async () => {
    const report = await captionEngine.generateVariants({ context: "x", customNotes: notes, useAI: false } as any, {});
    expect(report.usedAI).toBe(false);
    expect(report.variants[0].caption.renderedCaption).not.toContain("Catatan kurasi");
  });
});

describe("sample text never passes as final", () => {
  test("placeholders are recognised", () => {
    expect(isPlaceholderHeadline("karya ini: Ketika Batas Antara Realitas dan Ekspektasi Perlahan Memudar")).toBe(true);
    expect(isPlaceholderHeadline("**Your Name** Kembali ke Layar Lebar")).toBe(false);
    expect(isPlaceholderHeadline("Berita Kultur Terbaru")).toBe(true);
    expect(isPlaceholderSource("© SOURCE / OFFICIAL PRODUCTION COMMITTEE")).toBe(true);
    expect(isPlaceholderSource("© CGV INDONESIA")).toBe(false);
    expect(isPlaceholderCaption("Ada rasa dingin yang aneh setiap kali kita mengingat kembali bagaimana karya ini …")).toBe(true);
    expect(isPlaceholderCaption("Your Name kembali ke bioskop.")).toBe(false);
    // A new caption replaces them on the designs.
    expect(isReplaceableHeadline("karya ini: Ketika Batas Antara Realitas dan Ekspektasi Perlahan Memudar")).toBe(true);
    expect(isReplaceableHeadline("Judul yang ditulis orang")).toBe(false);
  });

  test("render: sample headline or credit, or no headline on a reel that shows one", () => {
    const classic = { type: "video", templateId: "tmpl_mokultur_white_reels", config: { layoutStyle: "mokultur-white", headline: "", source: "© SOURCE / OFFICIAL PRODUCTION COMMITTEE" } };
    expect(outputNeedsHeadline(classic)).toBe(true);
    expect(renderReadiness(classic).map((issue) => issue.field)).toEqual(["headline", "source"]);
    expect(renderReadiness({ ...classic, config: { layoutStyle: "mokultur-white", headline: "**Your Name** 4K", source: "© CGV INDONESIA" } })).toEqual([]);
    // Music and quote designs have their own text: no headline needed.
    expect(outputNeedsHeadline({ type: "video", templateId: "tmpl_mokultur_music_lyrics", config: { layoutStyle: "mokultur-music-lyrics" } })).toBe(false);
    // Carousels: the slides' sample text.
    expect(renderReadiness({ type: "carousel", config: {} }, [{ content: { title: "karya ini: Ketika Batas Antara Realitas dan Ekspektasi Perlahan Memudar" } }])[0].message).toContain("di salah satu halaman");
  });

  test("publish also needs a written caption", () => {
    const ready = { type: "video", config: { layoutStyle: "mokultur-white", headline: "Judul", source: "" } };
    expect(publishReadiness(ready, [], "")[0]).toMatchObject({ field: "caption", task: "caption" });
    expect(publishReadiness(ready, [], "Catatan kurasi: Tulis santai")[0].message).toContain("templat");
    expect(publishReadiness(ready, [], "Your Name kembali ke bioskop.")).toEqual([]);
    expect(readinessIssues({ headline: "", needsHeadline: false })).toEqual([]);
  });
});

describe("the panel: tries, queue and estimate", () => {
  test("details under the stage line", () => {
    const base = { id: "g", status: "queued", stage: "queued", error: null, input: {} as any, variants: [], usedAI: null, chosenIndex: null, createdAt: "", updatedAt: "" } as any;
    expect(generationDetails({ ...base, queue: { position: 2, total: 4 }, etaSeconds: 42 })).toEqual(["Antrean: posisi 2 dari 4", "Perkiraan selesai ±40 dtk lagi"]);
    expect(generationDetails({ ...base, stage: "retry", attempt: 2, auto: true, etaSeconds: 200 })).toEqual(["Caption otomatis dari pemrosesan konten", "Percobaan 2 dari 3", "Perkiraan selesai ±4 mnt lagi"]);
    expect(generationDetails({ ...base, status: "ready" })).toEqual([]);
    expect(formatEta(3)).toBe("±5 dtk");
  });
});
