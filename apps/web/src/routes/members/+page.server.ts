import type { PageServerLoad } from "./$types";
import { isAppAdmin, requireWorkspaceAdminPage } from "$lib/server/workspace";
import { listInvites, listMembers } from "$lib/server/members";

/** Anggota: the active workspace's members, for its admins (and the App Admin). */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace, user } = requireWorkspaceAdminPage(locals);
  const [members, invites] = await Promise.all([listMembers(workspace.id), listInvites(workspace.id)]);
  return { members, invites, actor: { userId: user.id, appAdmin: isAppAdmin(user) } };
};
