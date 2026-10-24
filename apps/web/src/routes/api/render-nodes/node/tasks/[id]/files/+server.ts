import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireHeldTask, requireNode } from "$lib/server/render-nodes";

/** GET ?name=work/overlay.png — one file of a task this node holds. */
export const GET: RequestHandler = async ({ request, params, url }) => {
  const auth = await requireNode(request);
  if ("response" in auth) return auth.response;
  const held = await requireHeldTask(params.id, auth.node.id);
  if ("response" in held) return held.response;
  const name = url.searchParams.get("name") || "";
  const files = ((held.task.spec as any)?.files || []) as Array<{ name: string }>;
  const file = files.some((entry) => entry.name === name) ? (held.task.serverPaths as Record<string, string>)[name] : undefined;
  if (!file) return json({ error: "File tidak ada di tugas ini." }, { status: 404 });
  const blob = (globalThis as any).Bun.file(file) as Blob;
  return new Response(blob, { headers: { "Content-Type": "application/octet-stream", "Content-Length": String(blob.size), "Cache-Control": "no-store" } });
};
