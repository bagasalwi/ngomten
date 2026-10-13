import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";

export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  const profiles = await db.select().from(schema.captionProfiles).where(eq(schema.captionProfiles.workspaceId, workspace.id));
  return { profiles };
};
