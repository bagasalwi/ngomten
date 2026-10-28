import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { deletePushSubscription, updatePushPreferences } from "@mokusocial/content-engine/src/push";

/** One of the account's devices: PATCH { preferences } (which types it gets), DELETE (turn off). */
export const PATCH: RequestHandler = async ({ locals, params, request }) => {
  const { user } = requireWorkspace(locals);
  const body = await request.json().catch(() => null);
  const preferences = await updatePushPreferences(user.id, params.id, body?.preferences);
  if (!preferences) throw error(404, "Perangkat tidak ditemukan.");
  return json({ preferences });
};

export const DELETE: RequestHandler = async ({ locals, params }) => {
  const { user } = requireWorkspace(locals);
  if (!(await deletePushSubscription(user.id, params.id))) throw error(404, "Perangkat tidak ditemukan.");
  return json({ ok: true });
};
