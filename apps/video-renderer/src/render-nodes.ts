/**
 * Render nodes: computers running the Mokusocial render app (Windows or Linux) that take over the
 * ffmpeg encode of a server render. The server keeps everything else (finding the media, capturing
 * the overlays, subtitles, the cover, storing the result): only the encode command — the slow
 * part — is offered, unchanged except for its paths, so a node's file is the server's file.
 *
 * Flow: renderVideo builds the encode command → encodeOnRenderNode() turns it into a task (files
 * under work/, in/ and fonts/, relative to the node's task folder, each with its sha256) when a node
 * is online → a node claims it (/api/render-nodes/claim), downloads the files it lacks, runs ffmpeg,
 * reports its position (which renews a 60 s lease) and uploads the MP4 in parts → the task is done
 * and the render goes on. Nobody claims it in 20 s, the node fails or stops reporting: the server
 * encodes it itself. RENDER_NODES=off turns the whole thing off.
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { db, schema } from "@mokusocial/database";
import { and, asc, eq, gt, isNull, lt, sql } from "drizzle-orm";

export const CLAIM_WINDOW_MS = 20_000;
export const LEASE_MS = 60_000;
/** A node is online when it reported within this time. */
export const NODE_ONLINE_MS = 45_000;
export const NODE_TOKEN_PREFIX = "mrn_";

export interface EncodeSpec {
  version: 1;
  /** The ffmpeg arguments, every path relative to the node's task folder. */
  args: string[];
  files: Array<{ name: string; sha256: string; size: number }>;
  /** The file ffmpeg writes (relative), uploaded back. */
  output: string;
  /** Seconds of video the encode writes (progress). */
  duration: number;
  /** false: the node must encode with x264 (RENDER_NODE_GPU=off); else it may use its GPU encoder. */
  gpu?: boolean;
}

/** What a node reports with a finished encode (1.1.0+): the encoder used and seconds per step. */
export interface EncodeReport { encoder: string; fallback: boolean; download: number; encode: number; upload: number }

export function parseEncodeReport(value: unknown): EncodeReport | null {
  const v = value as Record<string, unknown> | null;
  if (!v || typeof v !== "object" || typeof v.encoder !== "string") return null;
  const n = (x: unknown) => (Number.isFinite(Number(x)) ? Math.max(0, Math.min(36_000, Number(x))) : 0);
  return { encoder: v.encoder.slice(0, 16), fallback: v.fallback === true, download: n(v.download), encode: n(v.encode), upload: n(v.upload) };
}

export interface EncodeContext {
  tmpDir: string;
  /** The encode's output file (inside tmpDir). */
  output: string;
  /** Inputs outside tmpDir: the source media and Compare's media B. */
  externals: Array<{ path: string; as: string }>;
  /** libass fonts directory, when the command burns subtitles or lyrics. */
  fontsDir?: string;
  renderId: string;
  outputId: string;
  duration: number;
}

// ------------------------------------------------------------------------------------------------
// The task's command and files

/** A node uses its own cores: the server's thread caps (2 cores) would only slow it down. */
export function stripThreadLimits(args: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (["-threads", "-filter_threads", "-filter_complex_threads"].includes(args[i]) && i + 1 < args.length) { i++; continue; }
    out.push(args[i]);
  }
  return out;
}

export async function sha256File(file: string): Promise<string> {
  const hash = createHash("sha256");
  await new Promise<void>((resolve, reject) => fs.createReadStream(file).on("data", (chunk) => hash.update(chunk)).on("end", resolve).on("error", reject));
  return hash.digest("hex");
}

/**
 * The node's view of an encode: the command with relative paths and the files it needs, plus the
 * server paths behind those names. Null when a server path would remain in the command (an input
 * this function does not know): that render stays on the server.
 */
export async function buildEncodeSpec(args: string[], ctx: Pick<EncodeContext, "tmpDir" | "output" | "externals" | "fontsDir" | "duration">): Promise<{ spec: EncodeSpec; serverPaths: Record<string, string> } | null> {
  const tmpDir = path.resolve(ctx.tmpDir);
  const serverPaths: Record<string, string> = {};
  const replacements: Array<[string, string]> = [];
  const outputName = `work/${path.relative(tmpDir, path.resolve(ctx.output)).split(path.sep).join("/")}`;
  if (outputName.includes("..")) return null;

  for (const entry of await fsp.readdir(tmpDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const name = `work/${entry.name}`;
    if (name === outputName || name.startsWith(`${outputName}.`)) continue;
    serverPaths[name] = path.join(tmpDir, entry.name);
  }
  replacements.push([`${tmpDir}/`, "work/"]);
  for (const external of ctx.externals) {
    const resolved = path.resolve(external.path);
    if (resolved.startsWith(`${tmpDir}/`)) continue; // already shipped from work/
    const name = `in/${external.as}${path.extname(resolved).toLowerCase()}`;
    serverPaths[name] = resolved;
    replacements.push([resolved, name]);
  }
  const fontsDir = ctx.fontsDir ? path.resolve(ctx.fontsDir) : "";
  if (fontsDir && args.some((arg) => arg.includes(fontsDir))) {
    for (const entry of await fsp.readdir(fontsDir, { withFileTypes: true })) {
      if (entry.isFile() && /\.(ttf|otf|ttc)$/i.test(entry.name)) serverPaths[`fonts/${entry.name}`] = path.join(fontsDir, entry.name);
    }
    replacements.push([fontsDir, "fonts"]);
  }
  // Longest first: a path inside another one is replaced whole.
  replacements.sort((a, b) => b[0].length - a[0].length);
  const relative = stripThreadLimits(args).map((arg) => replacements.reduce((value, [from, to]) => value.split(from).join(to), arg));

  // Nothing of the server may remain: an unknown input keeps the render on the server.
  const leaks = [tmpDir, os.tmpdir() + "/", "/home/", "/var/", "/opt/", "/usr/", "/srv/", "/root/", ...ctx.externals.map((external) => path.resolve(external.path))];
  if (relative.some((arg) => leaks.some((prefix) => arg.includes(prefix)))) return null;
  if (!relative.includes(outputName)) return null;

  const files: EncodeSpec["files"] = [];
  for (const [name, file] of Object.entries(serverPaths)) {
    const stat = await fsp.stat(file);
    files.push({ name, sha256: await sha256File(file), size: stat.size });
  }
  const gpu = process.env.RENDER_NODE_GPU === "off" ? { gpu: false } : {};
  return { spec: { version: 1, args: relative, files, output: outputName, duration: ctx.duration, ...gpu }, serverPaths: { ...serverPaths, [outputName]: path.resolve(ctx.output) } };
}

// ------------------------------------------------------------------------------------------------
// Nodes

export function newNodeToken(): string {
  return `${NODE_TOKEN_PREFIX}${randomBytes(24).toString("base64url")}`;
}
export const hashNodeToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** The node behind a bearer token (not revoked), or null. */
export async function nodeForToken(token: string | null | undefined) {
  if (!token || !token.startsWith(NODE_TOKEN_PREFIX) || token.length > 200) return null;
  const [node] = await db.select().from(schema.renderNodes).where(and(eq(schema.renderNodes.tokenHash, hashNodeToken(token)), isNull(schema.renderNodes.revokedAt))).limit(1);
  return node ?? null;
}

/** Whether a node can take an encode now: reported recently and not paused. */
export async function renderNodeOnline(now = new Date()): Promise<boolean> {
  const [node] = await db.select({ id: schema.renderNodes.id }).from(schema.renderNodes)
    .where(and(isNull(schema.renderNodes.revokedAt), eq(schema.renderNodes.paused, false), gt(schema.renderNodes.lastSeenAt, new Date(now.getTime() - NODE_ONLINE_MS)))).limit(1);
  return Boolean(node);
}

// ------------------------------------------------------------------------------------------------
// The server side of a task

export interface EncodeDeps {
  online: () => Promise<boolean>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  onProgress?: (progress: number) => void;
}
const defaultDeps: EncodeDeps = { online: () => renderNodeOnline(), sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)), now: () => Date.now() };

/**
 * Offers the encode to a render node and waits for it. True: the output file is there (encoded by
 * a node). False: encode it on the server (no node, nobody claimed it in time, the node failed or
 * went quiet) — the task is closed first, so a late upload is refused.
 */
export async function encodeOnRenderNode(args: string[], ctx: EncodeContext, deps: EncodeDeps = defaultDeps): Promise<boolean> {
  if (process.env.RENDER_NODES === "off") return false;
  try {
    if (!(await deps.online())) return false;
    const built = await buildEncodeSpec(args, ctx);
    if (!built) { console.warn(`[render-nodes] ${ctx.renderId}: encode keeps a server path; encoding here.`); return false; }
    void pruneEncodeTasks().catch(() => undefined);
    const id = `enc_${Date.now()}_${randomBytes(4).toString("hex")}`;
    const createdAt = deps.now();
    await db.insert(schema.encodeTasks).values({ id, renderId: ctx.renderId, outputId: ctx.outputId, status: "queued", spec: built.spec as any, serverPaths: built.serverPaths, createdAt: new Date(createdAt) });
    const giveUpAt = createdAt + Math.min(45 * 60_000, Math.max(10 * 60_000, ctx.duration * 15_000));
    let lastProgress = -1;
    for (;;) {
      await deps.sleep(1000);
      const [task] = await db.select().from(schema.encodeTasks).where(eq(schema.encodeTasks.id, id)).limit(1);
      if (!task) return false;
      if (task.status === "done") return fs.existsSync(ctx.output) && fs.statSync(ctx.output).size > 0;
      if (task.status === "failed" || task.status === "cancelled") {
        console.warn(`[render-nodes] ${ctx.renderId}: node ${task.nodeId || "-"} ${task.status}${task.error ? `: ${task.error}` : ""}; encoding here.`);
        return false;
      }
      if (task.progress !== lastProgress) { lastProgress = task.progress; deps.onProgress?.(task.progress); }
      const now = deps.now();
      const reason = task.status === "queued" && now - createdAt > CLAIM_WINDOW_MS ? "cancelled"
        : task.status === "claimed" && task.leaseExpiresAt && task.leaseExpiresAt.getTime() < now ? "failed"
        : now > giveUpAt ? "failed" : null;
      if (reason && await closeTask(id, task.status, reason, reason === "cancelled" ? "Tidak ada mesin render yang mengambil tugas ini." : "Mesin render berhenti melapor.")) {
        if (reason === "failed") console.warn(`[render-nodes] ${ctx.renderId}: node ${task.nodeId} went quiet; encoding here.`);
        return false;
      }
    }
  } catch (error) {
    console.warn(`[render-nodes] ${ctx.renderId}: ${error instanceof Error ? error.message : error}; encoding here.`);
    return false;
  }
}

/** Moves a task from `from` to a closed state; false when it moved on meanwhile (a node took it). */
export async function closeTask(id: string, from: string, to: "cancelled" | "failed", error: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ status: schema.encodeTasks.status }).from(schema.encodeTasks).where(eq(schema.encodeTasks.id, id)).limit(1).for("update");
    if (!row || row.status !== from) return false;
    await tx.update(schema.encodeTasks).set({ status: to, error, completedAt: new Date() }).where(eq(schema.encodeTasks.id, id));
    return true;
  });
}

// ------------------------------------------------------------------------------------------------
// The node side (the API routes call these)

/**
 * The oldest queued task for this node, now claimed by `nodeId` with a fresh lease; null when there
 * is none. A task with `spec.forNode` (a bench aimed at one machine) goes to that node only.
 */
export async function claimTask(nodeId: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const queued = await tx.select().from(schema.encodeTasks)
      .where(and(eq(schema.encodeTasks.status, "queued"), gt(schema.encodeTasks.createdAt, new Date(now.getTime() - CLAIM_WINDOW_MS))))
      .orderBy(asc(schema.encodeTasks.createdAt)).limit(5).for("update", { skipLocked: true });
    const task = queued.find((row) => !(row.spec as any)?.forNode || (row.spec as any).forNode === nodeId);
    if (!task) return null;
    await tx.update(schema.encodeTasks).set({ status: "claimed", nodeId, claimedAt: now, leaseExpiresAt: new Date(now.getTime() + LEASE_MS) }).where(eq(schema.encodeTasks.id, task.id));
    return { ...task, status: "claimed", nodeId };
  });
}

/** A task this node holds (claimed, lease not yet expired), or null. */
export async function heldTask(taskId: string, nodeId: string, now = new Date()) {
  const [task] = await db.select().from(schema.encodeTasks).where(and(eq(schema.encodeTasks.id, taskId), eq(schema.encodeTasks.nodeId, nodeId), eq(schema.encodeTasks.status, "claimed"))).limit(1);
  if (!task || (task.leaseExpiresAt && task.leaseExpiresAt.getTime() < now.getTime())) return null;
  return task;
}

/** The node's position: the task's and the render's progress (5–95%), and a renewed lease. */
export async function reportTaskProgress(task: { id: string; renderId: string; spec: Record<string, any> }, seconds: number, now = new Date()) {
  const duration = Number(task.spec?.duration) || 0;
  const progress = duration > 0 ? Math.max(5, Math.min(95, Math.round(5 + 90 * seconds / duration))) : 5;
  await db.update(schema.encodeTasks).set({ progress, leaseExpiresAt: new Date(now.getTime() + LEASE_MS) }).where(and(eq(schema.encodeTasks.id, task.id), eq(schema.encodeTasks.status, "claimed")));
  await db.update(schema.renders).set({ progress }).where(eq(schema.renders.id, task.renderId));
  return progress;
}

/** The part file an upload is written to (renamed to the output once complete). */
export const uploadPartPath = (serverPaths: Record<string, string>, output: string) => `${serverPaths[output]}.node-upload`;

/**
 * The uploaded MP4 is complete: checked against its size and sha256, moved to where the render
 * expects it and the task marked done — in one step, so a task the server took back stays closed.
 */
export async function completeTask(taskId: string, nodeId: string, expected: { size: number; sha256: string }, report: EncodeReport | null = null): Promise<{ ok: true } | { ok: false; error: string }> {
  return db.transaction(async (tx) => {
    const [task] = await tx.select().from(schema.encodeTasks).where(eq(schema.encodeTasks.id, taskId)).limit(1).for("update");
    if (!task || task.nodeId !== nodeId || task.status !== "claimed") return { ok: false as const, error: "Tugas ini sudah tidak dipegang mesin ini." };
    const output = String((task.spec as any)?.output || "");
    const target = (task.serverPaths as Record<string, string>)[output];
    const part = uploadPartPath(task.serverPaths as Record<string, string>, output);
    if (!target || !fs.existsSync(part)) return { ok: false as const, error: "Hasil belum diunggah." };
    const size = fs.statSync(part).size;
    if (size !== expected.size || await sha256File(part) !== expected.sha256) return { ok: false as const, error: "Hasil unggahan tidak utuh." };
    await fsp.rename(part, target);
    await tx.update(schema.encodeTasks).set({ status: "done", progress: 100, completedAt: new Date(), ...(report ? { spec: { ...(task.spec as Record<string, any>), report } } : {}) }).where(eq(schema.encodeTasks.id, taskId));
    await tx.update(schema.renderNodes).set({ tasksDone: sql`${schema.renderNodes.tasksDone} + 1` }).where(eq(schema.renderNodes.id, nodeId));
    // The render says who encoded it (Antrian proses, the render list).
    await tx.update(schema.renders).set({ executor: "node" }).where(eq(schema.renders.id, task.renderId));
    return { ok: true as const };
  });
}

// ------------------------------------------------------------------------------------------------
// Bench tasks: encoder settings measured on a node (scripts/render-node-bench.ts)

/** Bench tasks are not renders: their task rows carry this instead of a render and output id. */
export const BENCH_ID = "bench";

/** A bench task (spec version 2) for the next node that asks; its id. */
export async function createBenchTask(spec: { files: EncodeSpec["files"]; duration: number; variants: Array<{ name: string; args: string[]; compareTo?: string }>; forNode?: string }, serverPaths: Record<string, string>): Promise<string> {
  const id = `enc_bench_${Date.now()}_${randomBytes(3).toString("hex")}`;
  await db.insert(schema.encodeTasks).values({ id, renderId: BENCH_ID, outputId: BENCH_ID, status: "queued", spec: { version: 2, kind: "bench", ...spec } as any, serverPaths, createdAt: new Date() });
  return id;
}

/** A node's bench results: stored on the task (spec.results), which is done. */
export async function completeBench(taskId: string, nodeId: string, results: unknown[], about: Record<string, unknown>): Promise<boolean> {
  const task = await heldTask(taskId, nodeId);
  if (!task || (task.spec as any)?.kind !== "bench") return false;
  await db.update(schema.encodeTasks).set({ status: "done", progress: 100, completedAt: new Date(), spec: { ...(task.spec as Record<string, any>), results: results.slice(0, 24), node: about } })
    .where(and(eq(schema.encodeTasks.id, taskId), eq(schema.encodeTasks.status, "claimed")));
  return true;
}

/** The node gave up on a task (ffmpeg failed, it was stopped): the server encodes it. */
export async function failTask(taskId: string, nodeId: string, error: string) {
  await db.update(schema.encodeTasks).set({ status: "failed", error: error.slice(0, 2000) || "Mesin render gagal.", completedAt: new Date() })
    .where(and(eq(schema.encodeTasks.id, taskId), eq(schema.encodeTasks.nodeId, nodeId), eq(schema.encodeTasks.status, "claimed")));
}

/** Closed tasks older than a week carry no information. */
export async function pruneEncodeTasks(now = new Date()) {
  await db.delete(schema.encodeTasks).where(lt(schema.encodeTasks.createdAt, new Date(now.getTime() - 7 * 24 * 3_600_000)));
}
