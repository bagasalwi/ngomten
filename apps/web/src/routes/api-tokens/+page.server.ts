import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { inArray } from "drizzle-orm";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";
import { API_SCOPES, DEFAULT_SCOPES, SCOPE_LABEL, listApiTokens } from "$lib/server/api-tokens";

/** Token API: agents (e.g. OpenBot) working in this workspace without a browser session. */
export const load: PageServerLoad = async ({ locals, url }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  const tokens = await listApiTokens(workspace.id);
  const ownerIds = [...new Set(tokens.map((token) => token.userId))];
  const owners = ownerIds.length ? await db.select({ id: schema.users.id, name: schema.users.name, username: schema.users.username }).from(schema.users).where(inArray(schema.users.id, ownerIds)) : [];
  const ownerName = new Map(owners.map((owner) => [owner.id, owner.username ? `@${owner.username}` : owner.name]));
  return {
    tokens: tokens.map((token) => ({ ...token, ownerName: ownerName.get(token.userId) ?? null })),
    scopes: API_SCOPES.map((scope) => ({ id: scope, label: SCOPE_LABEL[scope], default: DEFAULT_SCOPES.includes(scope) })),
    apiBase: `${url.origin}/api`,
  };
};
