import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { deletePushSubscription, findPushDevice, pushConfig, pushPayload, sendWebPush, testEvent } from "@mokusocial/content-engine/src/push";

/** "Kirim tes": one notification to this device now, and what the push service answered. */
export const POST: RequestHandler = async ({ locals, params }) => {
  const { user, workspace } = requireWorkspace(locals);
  const vapid = pushConfig();
  if (!vapid) throw error(404, "Notifikasi belum disiapkan di server ini.");
  const device = await findPushDevice(user.id, params.id);
  if (!device) throw error(404, "Perangkat tidak ditemukan.");
  const event = testEvent(workspace.id, user.id);
  const result = await sendWebPush(device.keys, pushPayload({ ...event.message, workspaceId: workspace.id }), vapid, { ttl: event.ttl, timeoutMs: 8000 });
  if (result.gone) {
    await deletePushSubscription(user.id, device.id);
    return json({ ok: false, gone: true, message: "Langganan perangkat ini sudah tidak berlaku. Aktifkan notifikasi lagi." }, { status: 410 });
  }
  if (!result.ok) return json({ ok: false, message: "Layanan notifikasi browser tidak menerima pesan tes. Coba lagi sebentar lagi." }, { status: 502 });
  return json({ ok: true });
};
