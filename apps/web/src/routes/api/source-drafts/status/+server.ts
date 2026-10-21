import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { setSourceDraftStatus } from "@mokusocial/content-engine";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";

/** Set Draft sumber items aside or back { ids, status: "dismissed" | "inbox" }. */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const ids = Array.isArray(body?.ids) ? body.ids.filter((id: unknown): id is string => typeof id === "string" && /^smi_[\w-]{8,64}$/.test(id)).slice(0, 200) : [];
  const status = body?.status === "inbox" ? "inbox" : body?.status === "dismissed" ? "dismissed" : null;
  if (!ids.length || !status) return json({ error: "Permintaan tidak lengkap." }, { status: 400 });
  return json({ updated: await setSourceDraftStatus(ids, workspace.id, status) });
};
