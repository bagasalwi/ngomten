import type { PageServerLoad } from "./$types";
import { isAppAdmin, requireWorkspaceAdminPage } from "$lib/server/workspace";
import { listMembers } from "$lib/server/members";

/** Anggota: the active workspace's members, for its admins (and the App Admin). */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace, user } = requireWorkspaceAdminPage(locals);
  return { members: await listMembers(workspace.id), actor: { userId: user.id, appAdmin: isAppAdmin(user) } };
};
