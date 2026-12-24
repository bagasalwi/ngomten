import { beforeEach, describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { workspaceLocals } from "./helpers/workspace-locals";

// Ubah Story: a scheduled Instagram post's Story settings, changed until the post is processed.
const NOW = new Date("2026-12-21T10:00:00Z");
const inTwoHours = new Date(NOW.getTime() + 2 * 3_600_000);
let targetRows: any[] = [];
let postRows: any[] = [];
let accountRows: any[] = [];
/** Rows the guarded update changed (0 = the worker took the target first). */
let changedRows = 1;
const fake = useFakeDb((table) => {
  if (table === fake.schema.publications) return targetRows;
  if (table === fake.schema.socialPosts) return postRows;
  if (table === fake.schema.socialAccounts) return accountRows;
  return [];
}, { affectedRows: () => changedRows });

const { updateTargetStory, StoryLockedError } = await import("../apps/web/src/lib/server/social-story");
const { PostInputError, publishedOutputIds } = await import("../apps/web/src/lib/server/social-posts");
const { normalizeWorkspacePrefs, saveWorkspacePrefs } = await import("../apps/web/src/lib/server/workspace-prefs");
const { PATCH } = await import("../apps/web/src/routes/api/social/posts/[id]/targets/[targetId]/story/+server");
const { META_COPY } = await import("../packages/publishing/src/meta");

const target = (extra: Record<string, unknown> = {}) => ({
  id: "pub_ig_1", postId: "sp_1", workspaceId: "ws_mokultur", platform: "instagram", status: "queued", socialAccountId: "sa_ig",
  options: { kind: "photo" }, ...extra,
});
const post = (scheduledAt: Date | null = inTwoHours) => ({ id: "sp_1", workspaceId: "ws_mokultur", scheduledAt, media: { kind: "photo", files: [{ storageKey: "renders/a.png", mimeType: "image/png" }] } });
const account = (metadata: Record<string, unknown> = { connection: "meta_token" }) => ({ id: "sa_ig", workspaceId: "ws_mokultur", platform: "instagram", username: "mokultur", metadata });
const updates = () => fake.writes.filter((write) => write.kind === "update" && write.table === fake.schema.publications);
const input = (extra: Record<string, unknown> = {}) => ({ postId: "sp_1", targetId: "pub_ig_1", workspaceId: "ws_mokultur", shareToStory: true, story: { content: "card", label: "Rilis" }, ...extra });

beforeEach(() => {
  fake.writes.length = 0;
  changedRows = 1;
  targetRows = [target()];
  postRows = [post()];
  accountRows = [account()];
});

describe("updateTargetStory", () => {
  test("a queued target of a post scheduled in two hours gets the new Story", async () => {
    const { options } = await updateTargetStory(input(), NOW);
    expect(options).toEqual({ kind: "photo", shareToStory: true, story: { content: "card", label: "Rilis", hint: null, background: { kind: "blur" }, showLogo: true } });
    expect(updates()[0].data).toMatchObject({ options });
  });

  test("a Facebook target's Story too: never held back by Instagram's refusal, no post sticker", async () => {
    targetRows = [target({ id: "pub_fa_1", platform: "facebook", socialAccountId: "sa_fb" })];
    accountRows = [{ ...account(), id: "sa_fb", platform: "facebook" }];
    const { options } = await updateTargetStory(input({ targetId: "pub_fa_1", story: { content: "sticker", label: "Rilis" } }), NOW);
    expect(options).toMatchObject({ shareToStory: true, story: { content: "card", label: "Rilis" } });
  });

  test("too late: due within a minute, already processing, a Story target, another workspace", async () => {
    postRows = [post(new Date(NOW.getTime() + 30_000))];
    await expect(updateTargetStory(input(), NOW)).rejects.toBeInstanceOf(StoryLockedError);
    postRows = [post()];
    targetRows = [target({ status: "processing" })];
    await expect(updateTargetStory(input(), NOW)).rejects.toBeInstanceOf(StoryLockedError);
    targetRows = [target({ options: { kind: "story", storyOf: "pub_ig_0" } })];
    await expect(updateTargetStory(input(), NOW)).rejects.toBeInstanceOf(StoryLockedError);
    targetRows = [];
    await expect(updateTargetStory(input({ workspaceId: "ws_other" }), NOW)).rejects.toBeInstanceOf(StoryLockedError);
    postRows = [post(null)];
    targetRows = [target()];
    await expect(updateTargetStory(input(), NOW)).rejects.toBeInstanceOf(StoryLockedError);
    expect(updates()).toHaveLength(0);
  });

  // Final review: the lock read only the post's time, and a guarded update that changed nothing
  // still answered as saved.
  test("a target requeued to run now is locked even when its post is hours away", async () => {
    targetRows = [target({ scheduledAt: new Date(NOW.getTime() + 20_000) })];
    await expect(updateTargetStory(input(), NOW)).rejects.toBeInstanceOf(StoryLockedError);
    expect(updates()).toHaveLength(0);
  });

  test("the worker taking the target between the check and the save is too late, not saved", async () => {
    changedRows = 0;
    await expect(updateTargetStory(input(), NOW)).rejects.toBeInstanceOf(StoryLockedError);
  });

  test("a token account that Instagram refused Stories for cannot turn Story on, only off", async () => {
    accountRows = [account({ connection: "meta_token", storyUnsupported: true })];
    const refused = updateTargetStory(input(), NOW);
    await expect(refused).rejects.toBeInstanceOf(PostInputError);
    await expect(updateTargetStory(input(), NOW)).rejects.toThrow(META_COPY.storyBusiness);
    const { options } = await updateTargetStory(input({ shareToStory: false }), NOW);
    expect(options.shareToStory).toBeUndefined();
  });

  test("a session account cannot have the same video; it gets the reshare sticker", async () => {
    accountRows = [account({ connection: "session" })];
    const { options } = await updateTargetStory(input({ story: { content: "video" } }), NOW);
    expect((options.story as any).content).toBe("sticker");
  });

  test("turning Story off keeps the choices, so turning it on again brings them back", async () => {
    targetRows = [target({ options: { kind: "photo", shareToStory: true, story: { content: "card", label: "Lama", hint: null, background: { kind: "brand" }, showLogo: true } } })];
    const { options } = await updateTargetStory(input({ shareToStory: false, story: undefined }), NOW);
    expect(options).toEqual({ kind: "photo", story: { content: "card", label: "Lama", hint: null, background: { kind: "brand" }, showLogo: true } });
  });
});

describe("Story defaults in workspace preferences", () => {
  test("read back with every field checked; nothing saved is null", () => {
    expect(normalizeWorkspacePrefs({ storyDefaults: { enabled: true, label: "Baru" } }).storyDefaults).toEqual({ enabled: true, label: "Baru", hint: null, background: { kind: "blur" }, showLogo: true });
    expect(normalizeWorkspacePrefs({}).storyDefaults).toBeNull();
    // Belajar dari hasil editan is on until somebody switches it off.
    expect([normalizeWorkspacePrefs({}).learnFromEdits, normalizeWorkspacePrefs({ learnFromEdits: false }).learnFromEdits]).toEqual([true, false]);
  });

  test("a value that is not an object is refused", async () => {
    expect(await saveWorkspacePrefs("ws_mokultur", { storyDefaults: "x" })).toEqual({ error: "storyDefaults harus berupa objek." });
  });
});

describe("PATCH …/targets/[targetId]/story", () => {
  // The route reads the real clock: its post is scheduled two hours from the real now.
  beforeEach(() => { postRows = [post(new Date(Date.now() + 2 * 3_600_000))]; });
  const request = (body: unknown, origin = "http://localhost") => new Request("http://localhost/api/social/posts/sp_1/targets/pub_ig_1/story", {
    method: "PATCH", headers: { "content-type": "application/json", origin }, body: JSON.stringify(body),
  });
  const call = (body: unknown, origin?: string) => PATCH({ locals: workspaceLocals(undefined, "creator"), params: { id: "sp_1", targetId: "pub_ig_1" }, request: request(body, origin), url: new URL("http://localhost/api/social/posts/sp_1/targets/pub_ig_1/story") } as any);

  test("another origin is refused", async () => {
    expect((await call({ shareToStory: true }, "https://evil.example")).status).toBe(403);
  });

  test("a post already processed answers 409 with the reason", async () => {
    targetRows = [target({ status: "published" })];
    const response = await call({ shareToStory: true, story: {} });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Post ini sudah diproses; Story tidak bisa diubah lagi." });
  });

  test("a refused Story is 400; a good change returns the options", async () => {
    accountRows = [account({ connection: "meta_token", storyUnsupported: true })];
    expect((await call({ shareToStory: true, story: {} })).status).toBe(400);
    accountRows = [account()];
    const ok = await call({ shareToStory: true, story: { content: "card" } });
    expect(ok.status).toBe(200);
    expect((await ok.json()).options.shareToStory).toBe(true);
  });

  test("shareToStory must be a boolean", async () => {
    expect((await call({ shareToStory: "yes" })).status).toBe(400);
  });
});

describe("publishedOutputIds (Buat post's Konten step)", () => {
  test("the outputs that already have a published post", async () => {
    targetRows = [{ outputId: "out_1" }, { outputId: "out_1" }, { outputId: null }];
    expect([...(await publishedOutputIds("ws_mokultur", ["out_1", "out_2"]))]).toEqual(["out_1"]);
    targetRows = [{ outputId: "out_9" }];
    expect((await publishedOutputIds("ws_mokultur", [])).size).toBe(0);
  });
});
