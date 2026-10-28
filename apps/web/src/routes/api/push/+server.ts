import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { listPushDevices, parsePushSubscription, pushConfig, savePushSubscription } from "@mokusocial/content-engine/src/push";

/**
 * Push notifications of the signed-in account. GET: whether the server has them (and the key the
 * browser subscribes with) and this account's devices. POST { subscription, preferences }: turn
 * them on for this browser (the page asks for permission first, after a tap).
 */
export const GET: RequestHandler = async ({ locals }) => {
  const { user } = requireWorkspace(locals);
  const vapid = pushConfig();
  if (!vapid) return json({ enabled: false, publicKey: null, devices: [] });
  return json({ enabled: true, publicKey: vapid.publicKey, devices: await listPushDevices(user.id) });
};

export const POST: RequestHandler = async ({ locals, request }) => {
  const { user, workspace } = requireWorkspace(locals);
  if (!pushConfig()) throw error(404, "Notifikasi belum disiapkan di server ini.");
  const body = await request.json().catch(() => null);
  const subscription = parsePushSubscription(body?.subscription);
  if (!subscription) throw error(400, "Langganan notifikasi dari browser ini tidak dikenali.");
  const device = await savePushSubscription({
    userId: user.id, workspaceId: workspace.id, subscription, userAgent: request.headers.get("user-agent"), preferences: body?.preferences,
    // The service worker after the browser renewed a subscription ("pushsubscriptionchange").
    replacesEndpoint: typeof body?.replaces === "string" ? body.replaces : null,
  });
  return json({ device });
};
