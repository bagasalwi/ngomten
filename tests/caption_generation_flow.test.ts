import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { workspaceLocals } from "./helpers/workspace-locals";
import { MOKULTUR_CAPTION_PROFILE, MOKULTUR_DISCLAIMER } from "./helpers/mokultur-caption";
import { renderStructuredCaption, captionEngine, CAPTION_MODES, DEFAULT_CONTENT_TYPES, EDITORIAL_PRIMARY_INSTRUCTION, sanitizeStructuredCaption } from "../packages/caption-engine/src";
import { generationProgress, pollGeneration, requestJson } from "../apps/web/src/lib/caption-generation";

/**
 * "Buat 3 pilihan" end to end without a database or an AI provider: the web routes against an
 * in-memory fake, the worker job with injected deps and the real engine (chat mocked), and the
 * editor's poll with a scripted fetch.
 */

const tables: Record<string, any[]> = {};
const fake = useFakeDb((table) => {
  for (const [name, rows] of Object.entries(tables)) if ((fake.schema as any)[name] === table) return rows;
  return [];
});
const writesTo = (name: string, kind?: string) => fake.writes.filter((write) => write.table === (fake.schema as any)[name] && (!kind || write.kind === kind));

const ORIGIN = "http://localhost";
const locals = workspaceLocals({ id: "usr_editor", username: "editor", name: "Editor", email: "e@example.invalid", role: "editor" }, "creator");
const CONTENT = { id: "cnt_1", workspaceId: "ws_mokultur", title: "Perfect Blue", context: "Perfect Blue tayang ulang", sourceText: null };

async function call(route: any, method: string, { params = {}, body }: { params?: Record<string, string>; body?: unknown } = {}) {
  const url = new URL("/x", ORIGIN);
  const request = new Request(url, { method, headers: { origin: ORIGIN, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  try {
    const response: Response = await route[method]({ locals, params, request, url });
    return { status: response.status, body: await response.json().catch(() => null) };
  } catch (error: any) {
    if (typeof error?.status === "number") return { status: error.status, body: error.body ?? null };
    throw error;
  }
}

const caption = (headline: string, hook: string) => [
  `## ${headline}`, hook, "Film ini membedah tekanan menjadi idola.",
  "Anime/Film: Perfect Blue\nStudio: Madhouse\nGenre/Status: Psychological Thriller\nRelease: 1997",
  "Adegan mana yang paling membekas?", "© 1997 Satoshi Kon / Madhouse / Rex Entertainment", MOKULTUR_DISCLAIMER,
  "#perfectblue #satoshikon #anime #filmanime #mokultur",
].join("\n\n");
const THREE = [1, 2, 3].map((n) => `=== PILIHAN ${n}: Sudut ${n} ===\n${caption(`Judul ${n}`, `Pembuka pilihan ${n} yang cukup panjang.`)}`).join("\n\n");

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

let mods: Record<string, any> = {};
beforeAll(async () => {
  mods = {
    generations: await import("../apps/web/src/routes/api/content/[id]/captions/generations/+server"),
    generation: await import("../apps/web/src/routes/api/content/[id]/captions/generations/[generationId]/+server"),
    choose: await import("../apps/web/src/routes/api/content/[id]/captions/generations/[generationId]/choose/+server"),
    caption: await import("../apps/web/src/routes/api/captions/[id]/+server"),
    style: await import("../apps/web/src/routes/api/caption-style/+server"),
    lib: await import("../apps/web/src/lib/server/caption-generations"),
    worker: await import("../apps/worker/src/caption-generation"),
  };
});

function reset() {
  fake.writes.length = 0;
  for (const key of Object.keys(tables)) delete tables[key];
  tables.contents = [CONTENT];
}

describe("web: queue, poll, choose", () => {
  test("POST stores the inputs, queues one caption.generate job (one attempt) and answers 202 at once", async () => {
    reset();
    const response = await call(mods.generations, "POST", { params: { id: "cnt_1" }, body: { context: "  Angle tayang ulang  ", trigger: "CAPTION Perfect Blue", editorialPrimary: true, style: { tones: ["santai", "kritis", "jenaka"], length: "singkat", notes: "Sebut tanggal" } } });
    expect(response.status).toBe(202);
    expect(response.body.created).toBe(true);
    expect(response.body.generation).toMatchObject({ status: "queued", stage: "queued", variants: [] });
    expect(response.body.generation.input).toEqual({ context: "Angle tayang ulang", trigger: "CAPTION Perfect Blue", editorialPrimary: true, style: { tones: ["santai", "kritis"], length: "singkat", notes: "Sebut tanggal" } });
    const [stored] = writesTo("captionGenerations", "insert");
    expect((stored.data as any).input.style.notes).toBe("Sebut tanggal");
    const [job] = writesTo("jobs", "insert");
    expect(job.data).toMatchObject({ type: "caption.generate", maxAttempt: 1, payload: { contentId: "cnt_1", generationId: (stored.data as any).id } });
    // No AI call happened inside the request.
    expect(writesTo("captions")).toHaveLength(0);
  });

  test("a run already going is returned instead of a second one", async () => {
    reset();
    const now = new Date();
    tables.captionGenerations = [{ id: "capgen_open", contentId: "cnt_1", status: "running", stage: "writing", jobId: "job_1", input: "{}", createdAt: now, updatedAt: now }];
    tables.jobs = [{ status: "running" }];
    const response = await call(mods.generations, "POST", { params: { id: "cnt_1" }, body: { context: "x" } });
    expect(response.status).toBe(202);
    expect(response.body).toMatchObject({ created: false, generation: { id: "capgen_open", status: "running", stage: "writing" } });
    expect(writesTo("jobs", "insert")).toHaveLength(0);
  });

  test("GET: a run whose job failed (or stalled) reads as failed with an Indonesian message and keeps its inputs", async () => {
    reset();
    const old = new Date(Date.now() - 2 * 60_000);
    tables.captionGenerations = [{ id: "capgen_1", contentId: "cnt_1", status: "running", stage: "facts", jobId: "job_1", input: JSON.stringify({ context: "Konteks saya", style: { tones: ["hangat"] } }), createdAt: old, updatedAt: old }];
    tables.jobs = [{ status: "failed" }];
    const response = await call(mods.generation, "GET", { params: { id: "cnt_1", generationId: "capgen_1" } });
    expect(response.status).toBe(200);
    expect(response.body.generation.status).toBe("failed");
    expect(response.body.generation.error).toContain("Isian Anda tetap tersimpan");
    expect(response.body.generation.input).toMatchObject({ context: "Konteks saya", style: { tones: ["hangat"] } });
    expect(writesTo("captionGenerations", "update")[0].data).toMatchObject({ status: "failed", stage: null });
  });

  test("settleGeneration: alive while the job runs; stale, missing or never-picked runs end", () => {
    const { settleGeneration, GENERATION_STALE_MS, GENERATION_QUEUE_STALE_MS } = mods.lib;
    const now = Date.now();
    const row = (status: string, ageMs: number, jobId: string | null = "job") => ({ status, jobId, createdAt: new Date(now - ageMs), updatedAt: new Date(now - ageMs) });
    expect(settleGeneration(row("running", 1000), { status: "running" }, now)).toBeNull();
    expect(settleGeneration(row("ready", 99_999_999), null, now)).toBeNull();
    expect(settleGeneration(row("running", GENERATION_STALE_MS + 1), { status: "running" }, now)?.status).toBe("failed");
    expect(settleGeneration(row("queued", 1000), null, now)?.error).toContain("terhenti");
    expect(settleGeneration(row("queued", GENERATION_QUEUE_STALE_MS + 1), { status: "pending" }, now)?.error).toContain("Antrean");
  });

  test("choose: the option becomes a new caption version (text and parts agree); the others stay on the run", async () => {
    reset();
    const variants = [1, 2, 3].map((n) => ({
      angle: `Sudut ${n}`,
      caption: sanitizeStructuredCaption({ headline: `Judul ${n}`, hook: `Pembuka ${n}.`, body: "Isi.", metadata: { title: "Perfect Blue", studio: "Madhouse" }, engagement: "Tanya?", copyright: ["© Madhouse"], disclaimer: MOKULTUR_DISCLAIMER, hashtags: ["#a", "#b", "#c", "#d", "#e"] }),
      warnings: [], provenance: { copyright: { status: n === 2 ? "editorial_fallback" : "verified" } }, copyrightSuggestions: [],
    }));
    const now = new Date();
    tables.captionGenerations = [{ id: "capgen_1", contentId: "cnt_1", status: "ready", input: { context: "Konteks", trigger: "CAPTION", style: { tones: ["santai"], length: "", notes: "" } }, variants: JSON.stringify(variants), report: { usedAI: true, model: "test-model", profileId: "cap_prof_mokultur", profileVersion: 3, disclaimer: MOKULTUR_DISCLAIMER }, createdAt: now, updatedAt: now }];
    tables.contentOutputs = [{ id: "out_1", type: "carousel", config: { headline: "Perfect Blue" } }];
    const response = await call(mods.choose, "POST", { params: { id: "cnt_1", generationId: "capgen_1" }, body: { index: 1 } });
    expect(response.status).toBe(201);
    const [inserted] = writesTo("captions", "insert");
    const row = inserted.data as any;
    expect(row.structuredContent.headline).toBe("Judul 2");
    expect(row.renderedContent).toBe(renderStructuredCaption(row.structuredContent));
    expect(row.generationMetadata).toMatchObject({ generationId: "capgen_1", variant: { index: 1, angle: "Sudut 2", of: 3 }, style: { tones: ["santai"] }, model: "test-model" });
    expect(row.profileId).toBe("cap_prof_mokultur");
    // The headline follows to the design that still shows the content title; an editorial fallback copyright does not.
    const [output] = writesTo("contentOutputs", "update");
    expect((output.data as any).config.headline).toBe("Judul 2");
    expect((output.data as any).config.source).toBeUndefined();
    expect(writesTo("contents", "update")[0].data).toMatchObject({ title: "Judul 2" });
    expect(writesTo("captionGenerations", "update")[0].data).toMatchObject({ status: "chosen", chosenIndex: 1, chosenCaptionId: row.id });
    expect(writesTo("captions", "insert")).toHaveLength(1);
  });

  test("choose refuses a thrown-away run and a missing option", async () => {
    reset();
    tables.captionGenerations = [{ id: "capgen_1", contentId: "cnt_1", status: "discarded", input: {}, variants: [], createdAt: new Date(), updatedAt: new Date() }];
    expect((await call(mods.choose, "POST", { params: { id: "cnt_1", generationId: "capgen_1" }, body: { index: 0 } })).status).toBe(409);
    tables.captionGenerations[0].status = "ready";
    const missing = await call(mods.choose, "POST", { params: { id: "cnt_1", generationId: "capgen_1" }, body: { index: 5 } });
    expect(missing).toMatchObject({ status: 404, body: { error: "Pilihan caption tidak ditemukan." } });
  });
});

describe("web: saving an edit and remembering a style", () => {
  const stored = sanitizeStructuredCaption({ headline: "Judul", hook: "Pembuka lama.", body: "Isi.", metadata: { title: "Perfect Blue" }, engagement: "Tanya?", copyright: [], disclaimer: MOKULTUR_DISCLAIMER, hashtags: ["#a", "#b", "#c", "#d", "#e"] });

  test("PATCH parts: text rendered from the parts; an empty caption is refused with the reason", async () => {
    reset();
    tables.captions = [{ caption: { id: "cap_1", contentId: "cnt_1", structuredContent: stored, renderedContent: stored.renderedCaption } }];
    const saved = await call(mods.caption, "PATCH", { params: { id: "cap_1" }, body: { structuredContent: { hook: "Pembuka baru." } } });
    expect(saved.status).toBe(200);
    const update = writesTo("captions", "update")[0].data as any;
    expect(update.structuredContent.hook).toBe("Pembuka baru.");
    expect(update.renderedContent).toBe(renderStructuredCaption(update.structuredContent));
    expect(update.renderedContent.startsWith("Pembuka baru.")).toBe(true);

    fake.writes.length = 0;
    const refused = await call(mods.caption, "PATCH", { params: { id: "cap_1" }, body: { renderedContent: "   " } });
    expect(refused).toEqual({ status: 400, body: { error: "Caption tidak boleh kosong." } });
    expect(writesTo("captions", "update")).toHaveLength(0);
  });

  test("caption style: saved normalized for the workspace (any member), cleared by DELETE", async () => {
    reset();
    const saved = await call(mods.style, "PUT", { body: { tones: ["SANTAI", "bohong"], length: "panjang", notes: "  Sapa pembaca  " } });
    expect(saved).toEqual({ status: 200, body: { style: { tones: ["santai"], length: "panjang", notes: "Sapa pembaca" } } });
    const [write] = writesTo("captionStyleDefaults", "insert");
    expect(write.data).toMatchObject({ workspaceId: "ws_mokultur", updatedBy: "usr_editor", style: { tones: ["santai"], length: "panjang" } });
    tables.captionStyleDefaults = [{ style: JSON.stringify({ tones: ["santai"], length: "panjang", notes: "Sapa pembaca" }) }];
    expect((await call(mods.style, "GET")).body).toEqual({ style: { tones: ["santai"], length: "panjang", notes: "Sapa pembaca" } });
    expect((await call(mods.style, "DELETE")).body).toEqual({ style: null });
    expect(writesTo("captionStyleDefaults", "delete")).toHaveLength(1);
    // An empty style is the same as forgetting it.
    expect((await call(mods.style, "PUT", { body: { tones: [], notes: " " } })).body).toEqual({ style: null });
  });
});

describe("worker: caption.generate with a generationId (AI mocked)", () => {
  function deps(overrides: Record<string, any> = {}) {
    const patches: any[] = [];
    const generation = { id: "capgen_1", contentId: "cnt_1", status: "queued", input: { context: "Angle: tayang ulang 4K", trigger: "CAPTION", editorialPrimary: true, style: { tones: ["hangat"], length: "singkat", notes: "Sebut versi 4K" } } };
    return {
      patches,
      deps: {
        load: async () => ({ generation, content: CONTENT, workspaceSlug: "mokultur", profile: MOKULTUR_CAPTION_PROFILE, profileRow: { id: "cap_prof_mokultur", version: 3 }, brandCategory: "Know Your Culture", storedFacts: {} }),
        update: async (_id: string, patch: any) => { patches.push(patch); },
        aiConfig: async () => ({ provider: "custom", apiBaseUrl: "https://ai.test/v1", apiKey: "k", model: "test-model", webSearch: false }),
        generate: (input: any, options: any) => captionEngine.generateVariants(input, options),
        ...overrides,
      },
    };
  }

  test("stages written in order, three options from one AI call, the inputs in the prompt", async () => {
    const bodies: any[] = [];
    globalThis.fetch = (async (input: any, init?: any) => {
      if (String(input).endsWith("/chat/completions")) {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ choices: [{ message: { content: THREE } }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as typeof fetch;
    const { patches, deps: injected } = deps();
    expect(await mods.worker.runCaptionGeneration("capgen_1", injected)).toBe("done");
    expect(bodies).toHaveLength(1);
    expect(patches.map((patch) => patch.status ?? `stage:${patch.stage}`)).toEqual(["running", "stage:facts", "stage:writing", "stage:checking", "ready"]);
    const ready = patches.at(-1);
    expect(ready.variants.map((variant: any) => variant.caption.headline)).toEqual(["Judul 1", "Judul 2", "Judul 3"]);
    expect(ready.report).toMatchObject({ usedAI: true, model: "test-model", profileId: "cap_prof_mokultur", profileVersion: 3, disclaimer: MOKULTUR_DISCLAIMER });
    const user = bodies[0].messages[1].content as string;
    expect(user).toContain("Angle: tayang ulang 4K");
    expect(user).toContain("Sebut versi 4K");
    expect(user).toContain(EDITORIAL_PRIMARY_INSTRUCTION);
    expect(user).toContain("Nada: hangat");
  });

  test("a mode alone writes with its preset; \"Tipe: …\" in the reference wins over the stored type for this run", async () => {
    const bodies: any[] = [];
    globalThis.fetch = (async (input: any, init?: any) => {
      if (String(input).endsWith("/chat/completions")) {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ choices: [{ message: { content: THREE } }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as typeof fetch;
    const generation = { id: "capgen_1", contentId: "cnt_1", status: "queued", input: { context: "Tipe: reupload\nMomen Mima di atas panggung.", mode: "berita" } };
    const { deps: injected } = deps({
      load: async () => ({
        generation, content: CONTENT, workspaceSlug: "mokultur", profile: MOKULTUR_CAPTION_PROFILE, profileRow: null, brandCategory: "Know Your Culture", storedFacts: {},
        contentType: "news", typePreset: DEFAULT_CONTENT_TYPES.news, typePresets: DEFAULT_CONTENT_TYPES,
      }),
    });
    expect(await mods.worker.runCaptionGeneration("capgen_1", injected)).toBe("done");
    const user = bodies[0].messages[1].content as string;
    // Mode Berita: its tone, length and note.
    expect(user).toContain("Nada: informatif dan padat");
    expect(user).toContain("Panjang: singkat");
    expect(user).toContain(CAPTION_MODES.berita.style.notes);
    expect(user).not.toContain(EDITORIAL_PRIMARY_INSTRUCTION);
    // The reference says reupload: that type's caption rule, not the stored Berita's.
    expect(user).toContain(DEFAULT_CONTENT_TYPES.reupload.caption);
    expect(user).not.toContain(DEFAULT_CONTENT_TYPES.news.caption);
  });

  test("a failure is written in Indonesian (inputs stay on the run) and the job fails too", async () => {
    const { patches, deps: injected } = deps({ generate: async () => { throw new Error("provider exploded"); } });
    await expect(mods.worker.runCaptionGeneration("capgen_1", injected)).rejects.toThrow("provider exploded");
    expect(patches.at(-1)).toEqual({ status: "failed", stage: null, error: mods.worker.CAPTION_GENERATION_FAILED });
    expect(patches.some((patch) => "input" in patch)).toBe(false);
  });

  test("no AI answer (provider refused, e.g. 400): the run fails with a clear message, no template options", async () => {
    const { patches, deps: injected } = deps({ generate: async () => ({ usedAI: false, variants: [{ angle: "", caption: { headline: null }, warnings: [], provenance: {}, copyrightSuggestions: [] }], facts: {}, tags: [], category: "" }) });
    expect(await mods.worker.runCaptionGeneration("capgen_1", injected)).toBe("done");
    expect(patches.at(-1)).toMatchObject({ status: "failed", stage: null, error: mods.worker.CAPTION_AI_NO_ANSWER, report: { attempts: 1 } });
    expect(patches.some((patch) => patch.status === "ready")).toBe(false);
  });

  test("AI service full (429/503/529, the backup model too): the run says so", async () => {
    const { patches, deps: injected } = deps({ generate: async () => ({ usedAI: false, aiFailure: "busy", variants: [{ angle: "", caption: { headline: null }, warnings: [], provenance: {}, copyrightSuggestions: [] }], facts: {}, tags: [], category: "" }) });
    expect(await mods.worker.runCaptionGeneration("capgen_1", injected)).toBe("done");
    expect(patches.at(-1)).toMatchObject({ status: "failed", stage: null, error: mods.worker.CAPTION_AI_BUSY, report: { attempts: 1 } });
    expect(mods.worker.CAPTION_AI_BUSY).toContain("Layanan AI sedang penuh");
  });

  test("a run thrown away (or finished) before the worker got to it is skipped", async () => {
    const { patches, deps: injected } = deps({ load: async () => ({ generation: { id: "capgen_1", status: "discarded", input: {} } }) });
    expect(await mods.worker.runCaptionGeneration("capgen_1", injected)).toBe("skipped");
    expect(patches).toHaveLength(0);
  });
});

describe("editor: poll and requests", () => {
  const view = (status: string, stage: string | null) => ({ id: "capgen_1", status, stage, error: null, input: {}, variants: [], usedAI: null, chosenIndex: null, createdAt: "", updatedAt: "" });

  test("polls until the run ends, through a dropped connection; progress copy per stage", async () => {
    const answers = [view("queued", "queued"), "drop", view("running", "facts"), view("running", "writing"), view("ready", null)];
    const seen: string[] = [];
    const fetchImpl = async () => {
      const next = answers.shift();
      if (next === "drop") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify({ generation: next }), { status: 200 });
    };
    const final = await pollGeneration("cnt_1", "capgen_1", (update) => seen.push(generationProgress(update as any)?.label ?? update.status), { fetchImpl, sleep: async () => {} });
    expect(final?.status).toBe("ready");
    expect(seen).toEqual(["Menunggu giliran…", "Mencari fakta…", "Menulis 3 pilihan…", "ready"]);
  });

  test("gives up with an Indonesian message after repeated failures; a cancelled poll stops quietly", async () => {
    const down = async () => { throw new TypeError("offline"); };
    await expect(pollGeneration("c", "g", () => {}, { fetchImpl: down, sleep: async () => {}, maxFailures: 3 })).rejects.toThrow("Koneksi terputus");
    expect(await pollGeneration("c", "g", () => {}, { fetchImpl: down, sleep: async () => {}, isCancelled: () => true })).toBeNull();
  });

  test("requestJson surfaces the server's message (a failed save keeps the editor open with it)", async () => {
    const failing = async () => new Response(JSON.stringify({ error: "Caption gagal disimpan. Coba lagi." }), { status: 500 });
    await expect(requestJson("/api/captions/cap_1", { method: "PATCH", body: {} }, "fallback", failing)).rejects.toThrow("Caption gagal disimpan. Coba lagi.");
    const silent = async () => new Response("oops", { status: 502 });
    await expect(requestJson("/x", {}, "Fallback Indonesia.", silent)).rejects.toThrow("Fallback Indonesia.");
    await expect(requestJson("/x", {}, "f", async () => { throw new TypeError("offline"); })).rejects.toThrow("Koneksi terputus");
  });
});
