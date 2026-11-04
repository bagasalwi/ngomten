import { json } from "@sveltejs/kit";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { heldTask, nodeForToken } from "@mokusocial/video-renderer/src/render-nodes";

/**
 * Render node requests carry `Authorization: Bearer mrn_…` (no session): the node, or a 401 response.
 * Every request also counts as the node reporting in.
 */
export async function requireNode(request: Request): Promise<{ node: NonNullable<Awaited<ReturnType<typeof nodeForToken>>> } | { response: Response }> {
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const node = await nodeForToken(token);
  if (!node) return { response: json({ error: "Token mesin render tidak dikenal atau sudah dicabut." }, { status: 401 }) };
  await db.update(schema.renderNodes).set({ lastSeenAt: new Date() }).where(eq(schema.renderNodes.id, node.id));
  return { node };
}

type HeldTask = NonNullable<Awaited<ReturnType<typeof heldTask>>>;

/** The task this node holds, or a 409 response (taken back by the server, or someone else's). */
export async function requireHeldTask(taskId: string, nodeId: string): Promise<{ task: HeldTask } | { response: Response }> {
  const task = await heldTask(taskId, nodeId);
  return task ? { task } : { response: json({ error: "Tugas ini sudah tidak dipegang mesin ini." }, { status: 409 }) };
}

/**
 * What each node said about its GPU in its last heartbeat (1.1.0+): the card, the encoders that
 * passed a test encode, and the one it uses. Kept in memory: a restart clears it until the next
 * heartbeat (15 s), and nothing else needs it.
 */
export interface NodeGpu { gpu: string; encoders: string[]; encoder: string }
const nodeGpus = new Map<string, NodeGpu>();
export const nodeGpu = (nodeId: string): NodeGpu | null => nodeGpus.get(nodeId) ?? null;
export function rememberNodeGpu(nodeId: string, body: any) {
  if (typeof body?.encoder !== "string") return;
  nodeGpus.set(nodeId, {
    gpu: String(body.gpu ?? "").slice(0, 200),
    encoders: Array.isArray(body.encoders) ? body.encoders.map(String).slice(0, 4) : [],
    encoder: body.encoder.slice(0, 16),
  });
}
