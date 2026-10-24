import fs from "node:fs";
import fsp from "node:fs/promises";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { uploadPartPath } from "@mokusocial/video-renderer/src/render-nodes";
import { requireHeldTask, requireNode } from "$lib/server/render-nodes";

/** Parts stay under Cloudflare's 100 MB request limit. */
const MAX_PART = 32 * 1024 * 1024;

/**
 * PUT ?offset=N (body: the bytes) — one part of the encoded MP4, written at its offset. The part
 * file is moved into place only by "complete". 409 with `size` when the offset does not follow.
 */
export const PUT: RequestHandler = async ({ request, params, url }) => {
  const auth = await requireNode(request);
  if ("response" in auth) return auth.response;
  const held = await requireHeldTask(params.id, auth.node.id);
  if ("response" in held) return held.response;
  const output = String((held.task.spec as any)?.output || "");
  const part = uploadPartPath(held.task.serverPaths as Record<string, string>, output);
  const offset = Number(url.searchParams.get("offset"));
  const current = fs.existsSync(part) ? fs.statSync(part).size : 0;
  if (!Number.isInteger(offset) || offset < 0 || (offset > 0 && offset !== current)) return json({ error: "Urutan bagian tidak cocok.", size: current }, { status: 409 });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > MAX_PART) return json({ error: "Bagian terlalu besar." }, { status: 413 });
  if (offset === 0) await fsp.writeFile(part, bytes);
  else await fsp.appendFile(part, bytes);
  return json({ size: offset + bytes.byteLength });
};
