import { describe, expect, test } from "bun:test";
import { schema } from "../packages/database/src";
import { useFakeDb } from "./helpers/fake-db";
import { MOKULTUR_WORKSPACE, workspaceLocals } from "./helpers/workspace-locals";

/** POST/GET /api/content/[id]/assets/join (Gabung video): who may join what, and what the editor is told while it runs. */
const video = (id: string, extra = {}) => ({ id, contentId: "cnt", type: "video", role: "source", duration: 60, ...extra });
let assets: any[] = [], jobs: any[] = [];
const { writes } = useFakeDb((table) => table === schema.contents ? [{ id: "cnt", workspaceId: MOKULTUR_WORKSPACE.id, deletedAt: null }] : table === schema.mediaAssets ? assets : table === schema.jobs ? jobs : []);
const { POST, GET } = await import("../apps/web/src/routes/api/content/[id]/assets/join/+server");
const post = async (assetIds: unknown, locals: any = workspaceLocals()) => {
  writes.length = 0;
  const response: Response = await (POST as any)({ params: { id: "cnt" }, locals, request: new Request("http://x/", { method: "POST", body: JSON.stringify({ assetIds }) }) });
  return { status: response.status, body: await response.json(), job: writes.find((w) => w.table === schema.jobs)?.data as any };
};
const get = async (jobId = "job_1") => (await (GET as any)({ params: { id: "cnt" }, locals: workspaceLocals(), url: new URL(`http://x/?jobId=${jobId}`) }) as Response).json();

describe("Gabung video: the route", () => {
  test("the content's videos in the order given become one job, tried once", async () => {
    assets = [video("a"), video("b"), video("c")];
    const { status, job } = await post(["c", "a", "c"]);
    expect(status).toBe(202);
    expect(job).toMatchObject({ type: "media.join", maxAttempt: 1, payload: { contentId: "cnt", assetIds: ["c", "a", "c"], joinedId: expect.stringMatching(/^ast_join_[0-9a-f]{24}$/) } });
  });
  test("one video, too many, somebody else's, a render or a photo are refused before a job is made", async () => {
    assets = [video("a"), video("r", { role: "render" }), video("p", { type: "image" }), video("o", { contentId: "other" }), video("long", { duration: 880 })];
    for (const ids of [["a"], [], "a", Array(9).fill("a"), ["a", 5]]) expect((await post(ids)).body.error).toContain("2–8 video");
    for (const id of ["r", "p", "o", "gone"]) expect((await post(["a", id])).body.error).toContain("Hanya video sumber");
    expect((await post(["a", "long"])).body.error).toContain("15 menit");
    expect(writes.filter((w) => w.table === schema.jobs)).toEqual([]);
  });
  test("signed out: no", async () => { await expect(post(["a", "b"], workspaceLocals(null))).rejects.toMatchObject({ status: expect.any(Number) }); });

  test("the editor hears pending, the finished video, or why not", async () => {
    const job = { id: "job_1", type: "media.join", status: "processing", payload: { contentId: "cnt", joinedId: "ast_join_1" } };
    assets = []; jobs = [job];
    expect(await get()).toEqual({ status: "pending" });
    assets = [video("ast_join_1")];
    expect(await get()).toMatchObject({ status: "completed", asset: { id: "ast_join_1" } });
    assets = []; jobs = [{ ...job, status: "failed", error: "Total video maksimal 15 menit." }];
    expect(await get()).toEqual({ status: "failed", error: "Total video maksimal 15 menit." });
    jobs = [{ ...job, payload: { contentId: "other", joinedId: "x" } }];
    await expect(get()).rejects.toMatchObject({ status: 404 });
  });
});
