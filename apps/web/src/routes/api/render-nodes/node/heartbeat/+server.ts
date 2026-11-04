import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { rememberNodeGpu, requireNode } from "$lib/server/render-nodes";

/** POST { platform, version, cores, ffmpeg, paused, gpu?, encoders?, encoder? } — the node reports in (every ~15 s). */
export const POST: RequestHandler = async ({ request }) => {
  const auth = await requireNode(request);
  if ("response" in auth) return auth.response;
  const body = await request.json().catch(() => ({}));
  const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : null);
  await db.update(schema.renderNodes).set({
    platform: text(body.platform, 64), version: text(body.version, 64), ffmpeg: text(body.ffmpeg, 255),
    cores: Number.isFinite(Number(body.cores)) ? Math.max(1, Math.min(1024, Math.round(Number(body.cores)))) : null,
    paused: body.paused === true, lastSeenAt: new Date(),
  }).where(eq(schema.renderNodes.id, auth.node.id));
  rememberNodeGpu(auth.node.id, body);
  return json({ ok: true, name: auth.node.name });
};
