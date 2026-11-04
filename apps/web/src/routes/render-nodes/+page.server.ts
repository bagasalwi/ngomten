import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { desc, inArray } from "drizzle-orm";
import { BENCH_ID, NODE_ONLINE_MS, parseEncodeReport } from "@mokusocial/video-renderer/src/render-nodes";
import { ENCODER_LABEL, isVideoEncoderId } from "@mokusocial/shared/src/video-encoder";
import { nodeGpu } from "$lib/server/render-nodes";
import { requireAppAdminPage } from "$lib/server/workspace";
import { FFMPEG_INSTALL, listRenderNodeDownloads } from "$lib/server/render-node-downloads";

/** App Admin: the render nodes and the last encodes offered to them. */
export const load: PageServerLoad = async ({ locals, url }) => {
  requireAppAdminPage(locals);
  const now = Date.now();
  const nodes = await db.select().from(schema.renderNodes).orderBy(desc(schema.renderNodes.createdAt));
  const tasks = await db.select({
    id: schema.encodeTasks.id, renderId: schema.encodeTasks.renderId, outputId: schema.encodeTasks.outputId, status: schema.encodeTasks.status,
    nodeId: schema.encodeTasks.nodeId, progress: schema.encodeTasks.progress, error: schema.encodeTasks.error,
    createdAt: schema.encodeTasks.createdAt, claimedAt: schema.encodeTasks.claimedAt, completedAt: schema.encodeTasks.completedAt, spec: schema.encodeTasks.spec,
  }).from(schema.encodeTasks).orderBy(desc(schema.encodeTasks.createdAt)).limit(15);
  const outputs = tasks.length ? await db.select({ id: schema.contentOutputs.id, name: schema.contentOutputs.name, contentId: schema.contentOutputs.contentId })
    .from(schema.contentOutputs).where(inArray(schema.contentOutputs.id, [...new Set(tasks.map((task) => task.outputId))])) : [];
  return {
    serverUrl: url.origin,
    // The node program per OS, built on this server (no GitHub release), and how to get ffmpeg.
    downloads: await listRenderNodeDownloads(),
    ffmpegInstall: FFMPEG_INSTALL,
    nodes: nodes.map((node) => ({
      id: node.id, name: node.name, platform: node.platform, version: node.version, cores: node.cores, ffmpeg: node.ffmpeg, tasksDone: node.tasksDone,
      lastSeenAt: node.lastSeenAt?.toISOString() || null, createdAt: node.createdAt.toISOString(),
      // 1.1.0+: the graphics card and the encoder it uses (from its last heartbeat).
      gpu: (() => { const info = nodeGpu(node.id); return info ? { name: info.gpu, encoder: isVideoEncoderId(info.encoder) ? ENCODER_LABEL[info.encoder] : info.encoder } : null; })(),
      state: node.revokedAt ? "revoked" : !node.lastSeenAt || now - node.lastSeenAt.getTime() > NODE_ONLINE_MS ? "offline" : node.paused ? "paused" : "online",
    })),
    tasks: tasks.map(({ spec, ...task }) => ({
      ...task,
      bench: task.renderId === BENCH_ID,
      // Encoder and seconds per step (download, encode, upload), from nodes 1.1.0+.
      report: (() => { const report = parseEncodeReport((spec as any)?.report); return report ? { ...report, encoder: isVideoEncoderId(report.encoder) ? ENCODER_LABEL[report.encoder] : report.encoder } : null; })(),
      createdAt: task.createdAt.toISOString(), claimedAt: task.claimedAt?.toISOString() || null, completedAt: task.completedAt?.toISOString() || null,
      nodeName: nodes.find((node) => node.id === task.nodeId)?.name || null,
      output: outputs.find((output) => output.id === task.outputId) || null,
    })),
  };
};
