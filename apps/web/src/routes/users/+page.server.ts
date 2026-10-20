import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { asc } from "drizzle-orm";
import { requireAppAdminPage } from "$lib/server/workspace";
import { listUsers, parseTier } from "$lib/server/user-directory";

/** Pengguna: every account in the app (App Admin only). */
export const load: PageServerLoad = async ({ locals, url }) => {
  requireAppAdminPage(locals);
  const tier = parseTier(url.searchParams.get("tier"));
  const q = url.searchParams.get("q") || "";
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const workspaces = await db.select({ id: schema.workspaces.id, name: schema.workspaces.name }).from(schema.workspaces).orderBy(asc(schema.workspaces.createdAt));
  return { ...(await listUsers({ q, tier, page })), tier, q, workspaces };
};
