import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { desc, eq } from "drizzle-orm";
import { isAppAdmin, requireWorkspaceOrAppAdmin } from "$lib/server/workspace";

/** The App Admin sees every job; anyone else only their active workspace's jobs. */
export const load: PageServerLoad = async ({ locals }) => {
  const { user, workspace } = requireWorkspaceOrAppAdmin(locals);
  const all = isAppAdmin(user);
  const query = db.select().from(schema.jobs);
  const jobs = await (all ? query : query.where(eq(schema.jobs.workspaceId, workspace!.id)))
    .orderBy(desc(schema.jobs.createdAt))
    .limit(50);

  return { jobs, allWorkspaces: all };
};
