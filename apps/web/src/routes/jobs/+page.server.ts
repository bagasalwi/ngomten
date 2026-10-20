import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { desc } from "drizzle-orm";
import { requireAppAdminPage } from "$lib/server/workspace";

/**
 * Antrian proses: the App Admin only (operations view of every workspace's jobs). Workspace
 * members follow their own renders on the content pages and the dashboard.
 */
export const load: PageServerLoad = async ({ locals }) => {
  requireAppAdminPage(locals);
  const jobs = await db.select().from(schema.jobs).orderBy(desc(schema.jobs.createdAt)).limit(50);
  return { jobs, allWorkspaces: true };
};
