import type { LayoutServerLoad } from "./$types";
import { workspaceBrand } from "@mokusocial/content-engine";
import { EMPTY_BRAND } from "@mokusocial/template-engine";
import { waitlistNewCount } from "$lib/server/waitlist";
import { pushEnabled } from "@mokusocial/content-engine/src/push";

export const load: LayoutServerLoad = async ({ locals }) => {
  const user = locals.user;
  return {
    user: user
      ? {
          id: user.id,
          username: user.username,
          name: user.name,
          email: user.email,
          role: user.role,
        }
      : null,
    /** Active workspace and the user's effective role in it ("admin" | "creator"). */
    workspace: locals.workspace,
    workspaceRole: locals.membership?.role ?? null,
    workspaces: locals.workspaces ?? [],
    isAppAdmin: user?.role === "admin",
    /** The active workspace's brand identity, for previews and editors (empty without a workspace). */
    brand: locals.workspace ? await workspaceBrand(locals.workspace.id) : EMPTY_BRAND,
    /** App Admins: waitlist sign-ups since they last opened the Waitlist page (sidebar badge). */
    waitlistNew: user?.role === "admin" ? await waitlistNewCount(user.id).catch(() => 0) : 0,
    /** Push notifications are set up on this server (VAPID keys): the account menu shows "Notifikasi". */
    pushNotifications: pushEnabled(),
  };
};
