import { afterAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { schema } from "../packages/database/src";
import { useFakeDb } from "./helpers/fake-db";
import { MOKULTUR_WORKSPACE, workspaceLocals } from "./helpers/workspace-locals";

/** Musik latar (Audio in the Reels editor): POST /api/content/[id]/assets with accept=audio. */
const dir = await mkdtemp(join(tmpdir(), "music-upload-"));
process.env.STORAGE_LOCAL_DIR = dir;
process.env.STORAGE_SETTINGS_FILE = join(dir, "settings.json");
afterAll(async () => { await rm(dir, { recursive: true, force: true }); });
let assets: any[] = [];
const { writes } = useFakeDb((table) => table === schema.contents ? [{ id: "cnt", workspaceId: MOKULTUR_WORKSPACE.id, deletedAt: null }] : table === schema.mediaAssets ? assets : []);
const { POST } = await import("../apps/web/src/routes/api/content/[id]/assets/+server");
const made = async (name: string, args: string[]) => {
  const file = join(dir, name), child = Bun.spawn(["ffmpeg", "-y", "-v", "error", ...args, file], { stderr: "inherit" });
  expect(await child.exited).toBe(0);
  return Buffer.from(await Bun.file(file).arrayBuffer());
};
const post = async (bytes: Uint8Array | string, name: string, type: string, accept = "audio") => {
  writes.length = 0;
  const form = new FormData();
  form.append("file", new File([bytes as any], name, { type }));
  form.append("accept", accept);
  const url = new URL("http://x/api/content/cnt/assets");
  const response: Response = await (POST as any)({ params: { id: "cnt" }, locals: workspaceLocals(), url, request: new Request(url, { method: "POST", body: form }) });
  return { status: response.status, body: await response.json() };
};

describe("uploading music", () => {
  test("a song becomes a music file of the content, with its length, once", async () => {
    const song = await made("song.mp3", ["-f", "lavfi", "-i", "sine=frequency=440:duration=3"]);
    const { status, body } = await post(song, "Lagu Tema.mp3", "audio/mpeg");
    expect(status).toBe(201);
    expect(body.asset).toMatchObject({ contentId: "cnt", role: "music", type: "audio", mimeType: "audio/mpeg", originalFilename: "Lagu Tema.mp3" });
    expect(body.asset.duration).toBeCloseTo(3, 0);
    expect(existsSync(join(dir, body.asset.storageKey))).toBe(true);
    expect(writes.filter((w) => w.kind === "insert")).toHaveLength(1);
    assets = [body.asset];
    expect(await post(song, "lagi.mp3", "audio/mpeg")).toMatchObject({ status: 200, body: { reused: true, asset: { id: body.asset.id } } });
  });
  test("what is not a song is refused, and a song is no picture", async () => {
    assets = [];
    await expect(post("bukan audio", "x.mp3", "audio/mpeg")).rejects.toMatchObject({ status: 400, body: { message: "File audio tidak valid atau rusak." } });
    await expect(post("x", "x.png", "image/png")).rejects.toMatchObject({ status: 400 });
    await expect(post("x", "x.mid", "audio/midi")).rejects.toMatchObject({ body: { message: expect.stringContaining("MP3") } });
    await expect(post("x", "x.mp3", "audio/mpeg", "video")).rejects.toMatchObject({ status: 400 });
    const picture = await made("silent.mp4", ["-f", "lavfi", "-i", "color=s=64x64:d=1", "-c:v", "libx264", "-pix_fmt", "yuv420p"]);
    await expect(post(picture, "silent.m4a", "audio/mp4")).rejects.toMatchObject({ body: { message: "File audio tidak valid atau rusak." } });
    expect(writes.filter((w) => w.kind === "insert")).toEqual([]);
  });
});
