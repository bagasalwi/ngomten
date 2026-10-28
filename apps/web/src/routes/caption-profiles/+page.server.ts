import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { asc, eq } from "drizzle-orm";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";
import { loadCaptionStyle } from "$lib/server/caption-style";

/** Workspace admins: this workspace's caption profiles, oldest first (generation uses the oldest active one). */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  const profiles = await db.select().from(schema.captionProfiles).where(eq(schema.captionProfiles.workspaceId, workspace.id))
    .orderBy(asc(schema.captionProfiles.createdAt), asc(schema.captionProfiles.id));
  // "Ingat gaya ini": the caption panel's remembered tones, length and notes (shown and editable here).
  return { profiles, captionStyle: await loadCaptionStyle(workspace.id) };
};
