import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";
import { LIMITS, rateLimited } from "$lib/server/rate-limit";
import { draftsToContent, MAX_DRAFTS_PER_REQUEST, readDraftPlan } from "$lib/server/source-drafts";

/** Turn Draft sumber items into content { ids, outputs?, bedah? } (up to 10 at once). */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  if (rateLimited(`source-drafts:${user.id}`, LIMITS.sourceDrafts)) return json({ error: "Terlalu banyak konten dibuat dalam satu jam. Coba lagi nanti." }, { status: 429 });
  const body = await request.json().catch(() => null);
  const ids = Array.isArray(body?.ids) ? body.ids.filter((id: unknown): id is string => typeof id === "string" && /^smi_[\w-]{8,64}$/.test(id)) : [];
  if (!ids.length) return json({ error: "Pilih draft yang akan dijadikan konten." }, { status: 400 });
  if (ids.length > MAX_DRAFTS_PER_REQUEST) return json({ error: `Maksimal ${MAX_DRAFTS_PER_REQUEST} draft sekaligus.` }, { status: 400 });
  const plan = await readDraftPlan(body, workspace.id);
  if ("error" in plan) return json({ error: plan.error }, { status: 400 });
  return json({ results: await draftsToContent(ids, workspace.id, user.id, plan, user.name || user.username || "") });
};
