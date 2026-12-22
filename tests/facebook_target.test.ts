import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { workspaceLocals } from "./helpers/workspace-locals";

// Instagram and Facebook from one post: a target per platform, and Kirim ke Facebook for a post
// that is already out. Nothing is queued unless every check passes.
let accountRows: any[] = [];
let postRows: any[] = [];
let targetRows: any[] = [];
const fake = useFakeDb((table) => {
  if (table === fake.schema.socialAccounts) return accountRows;
  if (table === fake.schema.socialPosts) return postRows;
  if (table === fake.schema.publications) return targetRows;
  return [];
});

// The publishing key is read when used: this file's own. File sizes come from `sizes`.
const realKey = process.env.SOCIAL_SECRETS_KEY;
process.env.SOCIAL_SECRETS_KEY = Buffer.alloc(32, 7).toString("base64");
const { getStorageProvider } = await import("../packages/storage/src/index");
const storage: any = getStorageProvider();
const sizes: Record<string, number> = {};
const realSize = storage.getSize, realExists = storage.exists, realPath = storage.getAbsoluteFilePath;
storage.getSize = async (key: string) => { if (!(key in sizes)) throw new Error("ENOENT"); return sizes[key]; };
storage.exists = async (key: string) => key in sizes;
// Every stored picture is this one (512 × 512), for the checks that open the file.
storage.getAbsoluteFilePath = () => new URL("../apps/web/static/icons/icon-512.png", import.meta.url).pathname;
afterAll(() => { storage.getSize = realSize; storage.exists = realExists; storage.getAbsoluteFilePath = realPath; process.env.SOCIAL_SECRETS_KEY = realKey ?? ""; });

const { contentEngine } = await import("../packages/content-engine/src/index");
const queued: any[] = [];
const realEnqueue = contentEngine.enqueueJob;
(contentEngine as any).enqueueJob = async (type: string, payload: any, at: Date) => { queued.push({ type, payload, at }); };
afterAll(() => { (contentEngine as any).enqueueJob = realEnqueue; });

const { createPost, targetOptions, PostInputError } = await import("../apps/web/src/lib/server/social-posts");
const { addFacebookTarget } = await import("../apps/web/src/lib/server/facebook-target");
const { POST: sendRoute } = await import("../apps/web/src/routes/api/social/posts/[id]/facebook/+server");
const { POST: retryRoute } = await import("../apps/web/src/routes/api/social/posts/[id]/targets/[targetId]/retry/+server");

const facebook = (extra: Record<string, unknown> = {}) => ({ id: "sa_fb", workspaceId: "ws_mokultur", platform: "facebook", username: "Ngobrolin Kultur", status: "active", secretData: "x", metadata: { connection: "meta_token" }, ...extra });
const reel = { storageKey: "renders/r.mp4", mimeType: "video/mp4", bytes: 9_000_000, width: 1080, height: 1920, duration: 42, fps: 30 };
const post = (extra: Record<string, unknown> = {}) => ({ id: "sp_1", workspaceId: "ws_mokultur", caption: "Halo", media: { kind: "reels", files: [reel] }, ...extra });
const igTarget = (extra: Record<string, unknown> = {}) => ({ id: "pub_in_1", postId: "sp_1", workspaceId: "ws_mokultur", contentId: "c1", outputId: "o1", platform: "instagram", status: "published", options: { kind: "reels" }, settings: null, ...extra });
const inserted = () => fake.writes.filter((write) => write.kind === "insert" && write.table === fake.schema.publications).map((write) => write.data as any);

beforeEach(() => {
  fake.writes.length = 0; queued.length = 0;
  for (const key of Object.keys(sizes)) delete sizes[key];
  sizes[reel.storageKey] = reel.bytes;
  accountRows = [facebook()]; postRows = [post()]; targetRows = [igTarget()];
});

describe("Buat post to Instagram and Facebook", () => {
  const instagram = (extra: Record<string, unknown> = {}) => ({ id: "sa_ig", workspaceId: "ws_mokultur", platform: "instagram", username: "ngobrolinkultur", status: "active", secretData: "x", metadata: { connection: "meta_token" }, ...extra });
  const picture = "social/ws_mokultur/a.png";
  const input = (igOptions: Record<string, unknown> = {}, fbOptions: Record<string, unknown> = {}) => ({
    caption: "Halo", instagramKind: "photo" as const, uploads: [{ storageKey: picture, mimeType: "image/png" }],
    targets: [{ platform: "instagram" as const, options: igOptions }, { platform: "facebook" as const, options: fbOptions }],
  });
  beforeEach(() => { sizes[picture] = 50_000; accountRows = [instagram(), facebook()]; });

  test("one post, a target and a job per platform; collaborators stay on Instagram", async () => {
    await createPost("ws_mokultur", "usr_test", input({ collaborators: ["teman"] }, { shareToStory: true, collaborators: ["teman"] }));
    const [targets] = inserted();
    expect(targets.map((target: any) => [target.platform, target.socialAccountId, target.options])).toEqual([
      ["instagram", "sa_ig", { kind: "photo", collaborators: ["teman"] }],
      ["facebook", "sa_fb", { kind: "photo", shareToStory: true }],
    ]);
    expect(new Set(targets.map((target: any) => target.postId)).size).toBe(1);
    expect(queued.map((job) => job.type)).toEqual(["publication.instagram", "publication.facebook"]);
  });

  test("Instagram's own share to Facebook together with the Page would post twice: refused", async () => {
    accountRows = [instagram({ metadata: { connection: "session" } }), facebook()];
    await expect(createPost("ws_mokultur", "usr_test", input({ shareToFacebook: true }))).rejects.toThrow("tidak tayang dua kali");
    expect(inserted()).toEqual([]);
  });

  test("Facebook without a usable token is refused by name", async () => {
    accountRows = [instagram(), facebook({ status: "needs_login" })];
    await expect(createPost("ws_mokultur", "usr_test", input())).rejects.toThrow("Akun Facebook perlu login ulang");
  });
});

describe("a new post's Facebook options", () => {
  const card = { content: "card", label: "Rilis" };
  test("the kind and its own Story, checked as a token account", () => {
    expect(targetOptions.facebook({ shareToStory: true, story: { ...card, content: "sticker" } }, "photo", [{ ...reel, mimeType: "image/png" }])).toEqual({
      kind: "photo", shareToStory: true, story: { content: "card", label: "Rilis", hint: null, background: { kind: "blur" }, showLogo: true },
    });
    expect(targetOptions.facebook({ shareToStory: true, story: { content: "video" } }, "reels", [reel])).toMatchObject({ story: { content: "video" } });
    expect(targetOptions.facebook({}, "reels", [reel])).toEqual({ kind: "reels" });
    // A Story post has no Story after it; unknown fields never reach the worker.
    expect(targetOptions.facebook({ shareToStory: true, collaborators: ["a"], storyFile: "x" }, "story", [reel])).toEqual({ kind: "story" });
  });
});

describe("Kirim ke Facebook", () => {
  test("adds one Facebook target to a post that is out, now and without a Story", async () => {
    targetRows = [igTarget({ options: { kind: "reels", shareToStory: true, collaborators: ["a"] } })];
    const { id } = await addFacebookTarget("ws_mokultur", "sp_1");
    expect(inserted()).toHaveLength(1);
    expect(inserted()[0]).toMatchObject({ id, postId: "sp_1", platform: "facebook", status: "queued", socialAccountId: "sa_fb", contentId: "c1", outputId: "o1", options: { kind: "reels" }, scheduledAt: null });
    expect(id).toStartWith("pub_fa_");
    expect(queued).toMatchObject([{ type: "publication.facebook", payload: { publicationId: id, workspaceId: "ws_mokultur" } }]);
  });

  const refused = async (message: string) => {
    const error = await addFacebookTarget("ws_mokultur", "sp_1").then(() => null, (cause) => cause);
    expect(error).toBeInstanceOf(PostInputError);
    expect([error.message, ...error.problems].join(" ")).toContain(message);
    expect(inserted()).toEqual([]);
    expect(queued).toEqual([]);
  };

  test("only once: a target that waits, runs, is out, failed or needs a look blocks another", async () => {
    for (const status of ["queued", "processing", "published", "failed", "needs_action"]) {
      targetRows = [igTarget(), igTarget({ id: "pub_fa_1", platform: "facebook", status })];
      await refused("sudah punya tujuan Facebook");
    }
    targetRows = [igTarget(), igTarget({ id: "pub_fa_1", platform: "facebook", status: "cancelled" })];
    expect((await addFacebookTarget("ws_mokultur", "sp_1")).id).toBeTruthy();
  });

  test("a post shared to Facebook by Instagram itself is not sent again", async () => {
    targetRows = [igTarget({ options: { kind: "reels", shareToFacebook: true } })];
    await refused("sudah dibagikan ke Facebook lewat Instagram");
  });

  test("not for a post that is not out yet, a Story, or one posted by hand", async () => {
    targetRows = [igTarget({ status: "queued" })];
    await refused("belum tayang");
    targetRows = [igTarget({ options: { kind: "story" } })];
    postRows = [post({ media: { kind: "story", files: [reel] } })];
    await refused("Story");
    postRows = [post({ media: { kind: "reels", manual: true, files: [] } })];
    targetRows = [igTarget({ settings: { manual: true } })];
    await refused("diposting manual");
  });

  test("the files must still be the ones that went out", async () => {
    delete sizes[reel.storageKey];
    await refused("sudah tidak ada");
    sizes[reel.storageKey] = reel.bytes + 1;
    await refused("sudah berubah");
  });

  test("Facebook must be connected, and the media must fit it", async () => {
    accountRows = [];
    await refused("belum dihubungkan");
    accountRows = [facebook({ status: "needs_login" })];
    await refused("perlu dihubungkan ulang");
    accountRows = [facebook()];
    postRows = [post({ media: { kind: "carousel", files: [reel, reel] } })];
    await refused("carousel berisi video");
  });

  const event = (path: string, params: Record<string, string>, body: unknown = {}) => ({
    locals: workspaceLocals(), params, url: new URL(`https://app.example${path}`),
    request: new Request(`https://app.example${path}`, { method: "POST", headers: { origin: "https://app.example", "content-type": "application/json" }, body: JSON.stringify(body) }),
  }) as any;

  test("the route answers with the target, or the reason in plain words", async () => {
    const ok = await sendRoute(event("/api/social/posts/sp_1/facebook", { id: "sp_1" }));
    expect(ok.status).toBe(201);
    targetRows = [igTarget({ status: "queued" })];
    const no = await sendRoute(event("/api/social/posts/sp_1/facebook", { id: "sp_1" }));
    expect(no.status).toBe(400);
    expect((await no.json()).error).toContain("belum tayang");
  });

  test("Coba lagi on an unclear Facebook post asks to look at the Page first", async () => {
    targetRows = [igTarget({ id: "pub_fa_1", platform: "facebook", status: "needs_action", responseMetadata: null })];
    const params = { id: "sp_1", targetId: "pub_fa_1" };
    const first = await retryRoute(event("/api/social/posts/sp_1/targets/pub_fa_1/retry", params));
    expect(first.status).toBe(409);
    expect((await first.json()).error).toContain("Facebook");
    expect((await retryRoute(event("/api/social/posts/sp_1/targets/pub_fa_1/retry", params, { confirmNotPosted: true }))).status).toBe(200);
    expect(queued[0].type).toBe("publication.facebook");
  });
});
