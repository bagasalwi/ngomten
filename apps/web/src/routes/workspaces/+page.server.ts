import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { asc } from "drizzle-orm";
import { requireAppAdminPage } from "$lib/server/workspace";
import { listWorkspacesWithMembers } from "$lib/server/workspace-admin";

/** App Admin: workspaces, their members, and every account that can be added. */
export const load: PageServerLoad = async ({ locals }) => {
  requireAppAdminPage(locals);
  const [workspaces, users] = await Promise.all([
    listWorkspacesWithMembers(),
    db.select({ id: schema.users.id, name: schema.users.name, username: schema.users.username, role: schema.users.role })
      .from(schema.users).orderBy(asc(schema.users.name)),
  ]);
  return { workspaces, users };
};
