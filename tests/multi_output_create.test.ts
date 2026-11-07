import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
// Importing the client creates an idle pool; every query below goes to fakes.
import * as realDatabase from "../packages/database/src";
import * as realEngine from "../packages/content-engine/src";
import * as outputFormats from "../apps/web/src/lib/output-formats";
import * as outputPlan from "../apps/web/src/lib/server/output-plan";

const { defaultOutputPlan, parseOutputRequests, sameOutputRequests, templatesForFormat } = outputFormats;
const { buildRequestedOutputInputs, createRequestedOutputs, sourceIdsForRequest } = outputPlan;

describe("output request validation", () => {
  test("accepts one entry per format and fills the default template", () => {
    const parsed = parseOutputRequests([{ format: "video" }, { format: "carousel", templateId: "tmpl_mokultur_cinema_images" }]);
    expect(parsed.error).toBeUndefined();
    expect(parsed.requests).toEqual([
      { format: "video", templateId: "tmpl_mokultur_white_reels" },
      { format: "carousel", templateId: "tmpl_mokultur_cinema_images" },
    ]);
  });

  test("parses the multipart JSON string form", () => {
    expect(parseOutputRequests(JSON.stringify([{ format: "single", templateId: "tmpl_mokultur_single_image" }])).requests).toHaveLength(1);
  });

  test("rejects empty, duplicate, unknown and mismatched requests", () => {
    expect(parseOutputRequests([]).error).toContain("minimal satu");
    expect(parseOutputRequests("{not json").error).toBeDefined();
    expect(parseOutputRequests({ format: "video" }).error).toBeDefined();
    expect(parseOutputRequests([{ format: "video" }, { format: "video" }]).error).toContain("sekali");
    expect(parseOutputRequests([{ format: "story" }]).error).toContain("tidak dikenal");
    // News New is single-only; a reel template is not an image template.
    expect(parseOutputRequests([{ format: "carousel", templateId: "tmpl_mokultur_news_new_images" }]).error).toContain("tidak cocok");
    expect(parseOutputRequests([{ format: "single", templateId: "tmpl_mokultur_white_reels" }]).error).toContain("tidak cocok");
    expect(parseOutputRequests([{ format: "video", templateId: "tmpl_mokultur_white_images" }]).error).toContain("tidak cocok");
  });

  test("default plan matches what each source produced before", () => {
    expect(defaultOutputPlan("video")).toEqual([{ format: "video", templateId: "tmpl_mokultur_white_reels" }]);
    expect(defaultOutputPlan("image", "carousel", "tmpl_mokultur_spotlight_images")).toEqual([{ format: "carousel", templateId: "tmpl_mokultur_spotlight_images" }]);
    expect(defaultOutputPlan("none")).toEqual([]);
    expect(sameOutputRequests(defaultOutputPlan("video"), [{ format: "video", templateId: "tmpl_mokultur_white_reels" }])).toBe(true);
  });

  test("the picker offers only the workspace's enabled templates, under its names and in its order", () => {
    const workspace = [
      { id: "tmpl_culture_collage_reels", name: "Kolase", isActive: true },
      { id: "tmpl_mokultur_white_reels", name: "Reels Putih", isActive: true },
      { id: "tmpl_mokultur_reels_card", name: "Reels Card", isActive: false },
      { id: "tmpl_mokultur_white_images", name: "Gambar Putih", isActive: true },
    ];
    expect(templatesForFormat("video", workspace)).toEqual([{ id: "tmpl_culture_collage_reels", name: "Kolase" }, { id: "tmpl_mokultur_white_reels", name: "Reels Putih" }]);
    expect(templatesForFormat("video", [])).toEqual([]);
    // Without a workspace list: every template that fits (validation).
    expect(templatesForFormat("video").map((template) => template.id)).toContain("tmpl_mokultur_reels_card");
    // The default plan only uses enabled templates; a format with none starts empty.
    expect(defaultOutputPlan("video", "single", undefined, workspace)).toEqual([{ format: "video", templateId: "tmpl_mokultur_white_reels" }]);
    expect(defaultOutputPlan("video", "single", undefined, [{ id: "tmpl_culture_collage_reels", name: "K", isActive: true }])).toEqual([{ format: "video", templateId: "tmpl_culture_collage_reels" }]);
    expect(defaultOutputPlan("video", "single", undefined, [])).toEqual([]);
  });
});

describe("requested output drafts", () => {
  const base = { contentId: "cnt_1", title: "Judul", summary: "Konteks", author: "Editor" };

  test("video, carousel and single share the content copy and are marked for the worker", () => {
    const inputs = buildRequestedOutputInputs({ ...base, requests: [
      { format: "video", templateId: "tmpl_mokultur_white_reels" },
      { format: "carousel", templateId: "tmpl_mokultur_white_images" },
      { format: "single", templateId: "tmpl_mokultur_single_image" },
    ], videoAssetId: "ast_video" });
    expect(inputs.map((input) => input.type)).toEqual(["video", "carousel", "carousel"]);
    expect(inputs[0]).toMatchObject({ templateId: "tmpl_mokultur_white_reels", name: "Classic White Reel", config: { requestedAtCreate: true, autoGenerated: true, aiSynced: false, mediaAssetId: "ast_video" } });
    // No template defaults are copied here: createOutput layers them.
    expect(inputs[0].config).not.toHaveProperty("headlineSize");
    expect(inputs[1].config).toMatchObject({ imageMode: "carousel", requestedAtCreate: true, autoSeed: { title: "Judul", source: "" } });
    expect(inputs[1].initialSlides!.map((slide) => slide.templateSlideType)).toEqual(["cover", "textImage"]);
    expect(inputs[1].initialSlides![0].content).toMatchObject({ title: "Judul", image: "" });
    expect(inputs[2].config).toMatchObject({ imageMode: "single" });
    expect(inputs[2].initialSlides).toHaveLength(1);
    expect(inputs[2].initialSlides![0].content).toMatchObject({ author: "Editor", bylinePrefix: "Oleh" });
  });

  test("uploaded images seed every image output; a single image keeps what its template holds", () => {
    const ids = ["a", "b", "c", "d"];
    expect(sourceIdsForRequest({ format: "single", templateId: "tmpl_mokultur_white_images" }, ids)).toEqual(["a"]);
    expect(sourceIdsForRequest({ format: "single", templateId: "tmpl_mokultur_news_new_images" }, ids)).toEqual(["a", "b", "c"]);
    const [carousel, single] = buildRequestedOutputInputs({ ...base, sourceAssetIds: ids, brand: { tagline: "MOKULTUR NEWS" }, requests: [
      { format: "carousel", templateId: "tmpl_mokultur_white_images" },
      { format: "single", templateId: "tmpl_mokultur_news_new_images" },
    ] });
    expect(carousel.initialSlides!.map((slide) => slide.content.image)).toEqual(ids);
    expect(single.initialSlides![0].content).toMatchObject({ image: "a", secondaryImage: "b", tertiaryImage: "c" });
    // News New keeps its own seed (badge/title/subtitle/source); the badge is the brand's tagline.
    expect((single.config as any).autoSeed.badge).toBe("MOKULTUR NEWS");
    const [neutral] = buildRequestedOutputInputs({ ...base, sourceAssetIds: ids, requests: [{ format: "single", templateId: "tmpl_mokultur_news_new_images" }] });
    expect((neutral.config as any).autoSeed.badge).toBe("");
  });

  test("outputs are created one after another through the single createOutput path", async () => {
    const order: string[] = [];
    const created = await createRequestedOutputs(
      buildRequestedOutputInputs({ ...base, requests: [{ format: "video", templateId: "tmpl_mokultur_white_reels" }, { format: "single", templateId: "tmpl_mokultur_white_images" }] }),
      async (input) => { order.push(input.type); await Bun.sleep(1); return { id: `out_${order.length}`, type: input.type, name: input.name }; },
    );
    expect(order).toEqual(["video", "carousel"]);
    expect(created.map((output) => output.id)).toEqual(["out_1", "out_2"]);
  });
});

describe("content page while requested outputs wait for the worker", async () => {
  const { isContentProcessing } = await import("../apps/web/src/lib/workflow");
  test("draft content with only requested outputs still counts as processing", () => {
    expect(isContentProcessing({ contentStatus: "draft" }, [])).toBe(true);
    expect(isContentProcessing({ contentStatus: "draft" }, [{ status: "draft", config: { requestedAtCreate: true } }])).toBe(true);
    // Easy-mode content keeps "draft" with an ordinary output: not processing.
    expect(isContentProcessing({ contentStatus: "draft" }, [{ status: "draft", config: {} }])).toBe(false);
    expect(isContentProcessing({ contentStatus: "editing" }, [{ status: "draft", config: { requestedAtCreate: true } }])).toBe(false);
  });
});

/** POST /api/content with the database and content engine mocked: nothing touches a real DB. */
describe("POST /api/content with outputs", () => {
  const calls = { createContent: [] as any[], createOutput: [] as any[], enqueueJob: [] as any[] };
  /** Rows every query answers: the workspace's templates (id, active in the bank, enabled here). */
  let templateRows: Array<{ id: string; isActive: boolean; isEnabled: boolean }> = [];
  const chain = (rows: () => any[]) => {
    const query: any = { from: () => query, innerJoin: () => query, where: () => query, limit: () => query, orderBy: () => query, then: (resolve: any, reject: any) => Promise.resolve(rows()).then(resolve, reject) };
    return query;
  };
  // Module mocks are process-wide in bun: fake only while these tests run and
  // delegate to the real modules otherwise, so other test files are unaffected.
  let active = false;
  const fakeDb: Record<string, unknown> = { select: () => chain(() => templateRows), insert: () => ({ values: async () => undefined }) };
  const fakeEngine: Record<string, unknown> = {
    createContent: async (input: any) => { calls.createContent.push(input); return { content: { id: "cnt_new", title: "YouTube Video abc" }, created: true }; },
    // The endpoint goes through the shared validation entry point (also used by source monitors).
    createFromSource: async (input: any) => fakeEngine.createContent({ ...input, enqueueProcessing: input.enqueueProcessing ?? true }),
    createOutput: async (input: any) => { calls.createOutput.push(input); return { id: `out_${calls.createOutput.length}`, type: input.type, name: input.name }; },
    enqueueJob: async (...args: any[]) => { calls.enqueueJob.push(args); return { id: "job_1" }; },
  };
  const guarded = (real: object, fake: Record<string, unknown>, name: string) => new Proxy(real, {
    get(target, property, receiver) {
      if (!active) return Reflect.get(target, property, receiver);
      if (typeof property === "string" && property in fake) return fake[property];
      throw new Error(`${name}.${String(property)} is not mocked in this test`);
    },
  });
  mock.module("@mokusocial/database", () => ({ ...realDatabase, db: guarded(realDatabase.db, fakeDb, "db") }));
  mock.module("@mokusocial/content-engine", () => ({ ...realEngine, contentEngine: guarded(realEngine.contentEngine, fakeEngine, "contentEngine") }));
  beforeAll(() => { active = true; });
  afterAll(() => { active = false; });
  mock.module("$lib/server/content-list", () => ({ listContents: async () => ({}), parseStage: () => "all", parseKind: () => "all", parseSort: () => "newest", parseDownloaded: () => undefined, parsePipelineStage: () => undefined, decodeCursor: () => null, parseListFilters: () => ({ query: {} }), quickCounts: async () => null, contentIdsMatching: async () => ({ ids: [], more: false }) }));
  mock.module("$lib/output-formats", () => outputFormats);
  mock.module("$lib/server/output-plan", () => outputPlan);

  const post = async (body: unknown) => {
    const { POST } = await import("../apps/web/src/routes/api/content/+server");
    const request = new Request("http://localhost/api/content", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return (POST as any)({ request, locals: { user: { id: "usr_1", name: "Editor" }, workspace: { id: "ws_1", name: "W", slug: "w" }, membership: { workspaceId: "ws_1", role: "creator", viaAppAdmin: false } } });
  };
  const link = { sourceType: "url", sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" };

  const enabled = (...ids: string[]) => ids.map((id) => ({ id, isActive: true, isEnabled: true }));
  beforeEach(() => { calls.createContent = []; calls.createOutput = []; calls.enqueueJob = []; templateRows = []; });

  test("without outputs the request is unchanged: no outputs here, processing enqueued by createContent", async () => {
    const response = await post(link);
    expect(response.status).toBe(201);
    expect(calls.createContent[0].enqueueProcessing).toBe(true);
    expect(calls.createContent[0].workspaceId).toBe("ws_1");
    expect(calls.createOutput).toHaveLength(0);
    expect((await response.json()).outputs).toEqual([]);
  });

  test("creates every chosen output, then enqueues processing once", async () => {
    templateRows = enabled("tmpl_pop_culture_spotlight_reels", "tmpl_mokultur_white_images");
    const response = await post({ ...link, outputs: [{ format: "video", templateId: "tmpl_pop_culture_spotlight_reels" }, { format: "carousel" }, { format: "single" }] });
    expect(response.status).toBe(201);
    expect(calls.createContent[0].enqueueProcessing).toBe(false);
    expect(calls.createOutput.map((input) => [input.type, input.templateId, input.contentId])).toEqual([
      ["video", "tmpl_pop_culture_spotlight_reels", "cnt_new"],
      ["carousel", "tmpl_mokultur_white_images", "cnt_new"],
      ["carousel", "tmpl_mokultur_white_images", "cnt_new"],
    ]);
    expect(calls.enqueueJob).toHaveLength(1);
    expect((await response.json()).outputs[0]).toEqual({ id: "out_1", type: "video" });
  });

  test("invalid or inactive choices fail before anything is created", async () => {
    await expect(post({ ...link, outputs: [] })).rejects.toMatchObject({ status: 400 });
    await expect(post({ ...link, outputs: [{ format: "carousel", templateId: "tmpl_mokultur_news_new_images" }] })).rejects.toMatchObject({ status: 400 });
    // Switched off in the bank, or never added to this workspace.
    templateRows = [{ id: "tmpl_culture_collage_reels", isActive: false, isEnabled: true }];
    await expect(post({ ...link, outputs: [{ format: "video", templateId: "tmpl_culture_collage_reels" }] })).rejects.toMatchObject({ status: 400 });
    templateRows = [];
    await expect(post({ ...link, outputs: [{ format: "video", templateId: "tmpl_mokultur_white_reels" }] })).rejects.toMatchObject({ status: 400 });
    expect(calls.createContent).toHaveLength(0);
    expect(calls.createOutput).toHaveLength(0);
  });
});
