import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { completeTask, parseEncodeReport } from "@mokusocial/video-renderer/src/render-nodes";
import { requireNode } from "$lib/server/render-nodes";

/** POST { size, sha256, report? } — the upload is whole: the render goes on with this file. `report` (1.1.0+): encoder and seconds per step. */
export const POST: RequestHandler = async ({ request, params }) => {
  const auth = await requireNode(request);
  if ("response" in auth) return auth.response;
  const body = await request.json().catch(() => ({}));
  const size = Number(body.size), sha256 = typeof body.sha256 === "string" ? body.sha256.toLowerCase() : "";
  if (!Number.isInteger(size) || size <= 0 || !/^[0-9a-f]{64}$/.test(sha256)) return json({ error: "Ukuran atau sha256 hasil tidak valid." }, { status: 400 });
  const result = await completeTask(params.id, auth.node.id, { size, sha256 }, parseEncodeReport(body.report));
  return result.ok ? json({ ok: true }) : json({ error: result.error }, { status: 409 });
};
