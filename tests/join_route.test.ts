import { describe, expect, test } from "bun:test";
import { schema } from "../packages/database/src";
import { useFakeDb } from "./helpers/fake-db";
import { MOKULTUR_WORKSPACE, workspaceLocals } from "./helpers/workspace-locals";

/** POST/GET /api/content/[id]/assets/join (Gabung video & foto): who may join what, and what the editor is told while it runs. */
const video = (id: string, extra = {}) => ({ id, contentId: "cnt", type: "video", role: "source", duration: 60, ...extra });
let assets: any[] = [], jobs: any[] = [];
const { writes } = useFakeDb((table) => table === schema.contents ? [{ id: "cnt", workspaceId: MOKULTUR_WORKSPACE.id, deletedAt: null }] : table === schema.mediaAssets ? assets : table === schema.jobs ? jobs : []);
const { POST, GET } = await import("../apps/web/src/routes/api/content/[id]/assets/join/+server");
const photo = (id: string, extra = {}) => ({ id, contentId: "cnt", type: "image", role: "source", duration: null, ...extra });
const post = async (assetIds: unknown, locals: any = workspaceLocals(), extra: Record<string, unknown> = {}) => {
  writes.length = 0;
  const response: Response = await (POST as any)({ params: { id: "cnt" }, locals, request: new Request("http://x/", { method: "POST", body: JSON.stringify({ assetIds, ...extra }) }) });
  return { status: response.status, body: await response.json(), job: writes.find((w) => w.table === schema.jobs)?.data as any };
};
const get = async (jobId = "job_1") => (await (GET as any)({ params: { id: "cnt" }, locals: workspaceLocals(), url: new URL(`http://x/?jobId=${jobId}`) }) as Response).json();

describe("Gabung video: the route", () => {
  test("the content's videos in the order given become one job, tried once", async () => {
    assets = [video("a"), video("b"), video("c")];
    const { status, job } = await post(["c", "a", "c"]);
    expect(status).toBe(202);
    expect(job).toMatchObject({ type: "media.join", maxAttempt: 1, payload: { contentId: "cnt", assetIds: ["c", "a", "c"], joinedId: expect.stringMatching(/^ast_join_[0-9a-f]{24}$/), photoSeconds: 3 } });
  });
  test("photos join with videos, and one photo alone becomes a video, each shown the seconds asked", async () => {
    assets = [video("a"), photo("p"), photo("q")];
    expect((await post(["p", "a", "q"], undefined, { photoSeconds: 5 })).job).toMatchObject({ payload: { assetIds: ["p", "a", "q"], photoSeconds: 5 } });
    expect((await post(["p"])).job).toMatchObject({ payload: { assetIds: ["p"], photoSeconds: 3 } });
  });
  test("one video, too many, somebody else's, a render, a cover or a frame, a bad length are refused before a job is made", async () => {
    assets = [video("a"), photo("p"), video("r", { role: "render" }), photo("cv", { role: "cover" }), photo("fr", { role: "frame" }), video("o", { contentId: "other" }), video("long", { duration: 880 })];
    expect((await post(["a"])).body.error).toContain("minimal 2 video");
    for (const ids of [[], "a", ["a", 5]]) expect((await post(ids)).body.error).toContain("Pilih video atau foto");
    expect((await post(Array(9).fill("a"))).body.error).toContain("Maksimal 8 video");
    expect((await post(Array(21).fill("p"))).body.error).toContain("Maksimal 20 video dan foto");
    for (const id of ["r", "cv", "fr", "o", "gone"]) expect((await post(["a", id])).body.error).toContain("Hanya video dan foto sumber");
    expect((await post(["a", "long"])).body.error).toContain("15 menit");
    for (const seconds of [0, 11, 2.5, "3"]) expect((await post(["p"], undefined, { photoSeconds: seconds })).body.error).toContain("Lama tiap foto");
    expect(writes.filter((w) => w.table === schema.jobs)).toEqual([]);
  });
  test("tahap 3: each photo's settings and the transition reach the job; a photo's own length counts", async () => {
    assets = [video("a"), photo("p"), video("near", { duration: 895 })];
    const parts = [null, { seconds: 6, motion: "pan", fit: "fill", focusX: 20, focusY: 80 }];
    expect((await post(["a", "p"], undefined, { parts, transition: "fade" })).job).toMatchObject({ payload: { assetIds: ["a", "p"], parts, transition: "fade" } });
    expect((await post(["a", "p"], undefined, { parts: [null] })).body.error).toContain("tidak cocok");
    expect((await post(["a", "p"], undefined, { parts: [null, { motion: "spin" }] })).body.error).toContain("Gerak foto");
    expect((await post(["a", "p"], undefined, { transition: "wipe" })).body.error).toContain("Transisi");
    // 895 s of video and a photo of 3 s fit in 15 minutes; with 10 s it does not.
    expect((await post(["near", "p"])).status).toBe(202);
    expect((await post(["near", "p"], undefined, { parts: [null, { seconds: 10 }] })).body.error).toContain("15 menit");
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
