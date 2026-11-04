import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { completeBench } from "@mokusocial/video-renderer/src/render-nodes";
import { requireNode } from "$lib/server/render-nodes";

/** POST { results, gpu, encoders, version } — a bench task's measurements (scripts/render-node-bench.ts reads them). */
export const POST: RequestHandler = async ({ request, params }) => {
  const auth = await requireNode(request);
  if ("response" in auth) return auth.response;
  const body = await request.json().catch(() => ({}));
  const results = (Array.isArray(body.results) ? body.results : []).map((item: any) => ({
    name: String(item?.name ?? "").slice(0, 80), ok: item?.ok === true,
    seconds: Number(item?.seconds) || 0, bytes: Number(item?.bytes) || 0,
    ...(Number.isFinite(Number(item?.ssim)) && item?.ssim !== undefined ? { ssim: Number(item.ssim) } : {}),
    ...(item?.error ? { error: String(item.error).slice(0, 600) } : {}),
  }));
  const about = { gpu: String(body.gpu ?? "").slice(0, 200), encoders: Array.isArray(body.encoders) ? body.encoders.map(String).slice(0, 4) : [], version: String(body.version ?? "").slice(0, 16) };
  return (await completeBench(params.id, auth.node.id, results, about)) ? json({ ok: true }) : json({ error: "Tugas ini sudah tidak dipegang mesin ini." }, { status: 409 });
};
