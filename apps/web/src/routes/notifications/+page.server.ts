import type { PageServerLoad } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { PUSH_TYPES, PUSH_TYPE_COPY, listPushDevices, pushConfig } from "@mokusocial/content-engine/src/push";

/** Notifikasi: push notifications on this device, per type, and the account's other devices. */
export const load: PageServerLoad = async ({ locals }) => {
  const { user, membership } = requireWorkspace(locals);
  const vapid = pushConfig();
  const admin = membership.role === "admin";
  return {
    enabled: Boolean(vapid),
    publicKey: vapid?.publicKey ?? null,
    devices: vapid ? await listPushDevices(user.id) : [],
    // "Akun perlu login ulang" goes to workspace admins only.
    types: PUSH_TYPES.filter((type) => type !== "account" || admin).map((type) => ({ type, ...PUSH_TYPE_COPY[type] })),
  };
};
