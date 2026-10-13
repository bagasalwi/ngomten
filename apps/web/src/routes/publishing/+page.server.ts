import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { asc, eq } from "drizzle-orm";
import { SOCIAL_ACCOUNT_PUBLIC_FIELDS } from "$lib/server/social-accounts";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";

/** Workspace admins: this workspace's publishing accounts (credentials never leave the server). */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  const socialAccounts = await db.select(SOCIAL_ACCOUNT_PUBLIC_FIELDS).from(schema.socialAccounts)
    .where(eq(schema.socialAccounts.workspaceId, workspace.id)).orderBy(asc(schema.socialAccounts.platform), asc(schema.socialAccounts.displayName));
  return { socialAccounts, metaGraphApiVersion: process.env.META_GRAPH_API_VERSION || "v26.0" };
};
