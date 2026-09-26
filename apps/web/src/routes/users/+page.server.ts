import type { PageServerLoad } from "./$types";
import { redirect } from "@sveltejs/kit";
import { db, schema } from "@mokusocial/database";
import { count, desc } from "drizzle-orm";
import { requireAdmin } from "$lib/server/auth";
import { USER_PUBLIC_FIELDS } from "$lib/server/users";

export const load: PageServerLoad = async ({ locals }) => {
  try { await requireAdmin((locals as any).user || null); } catch { throw redirect(303, "/dashboard"); }
  const limit = 25;
  const users = await db.select(USER_PUBLIC_FIELDS)
    .from(schema.users).orderBy(desc(schema.users.createdAt)).limit(limit);
  const [{ total }] = await db.select({ total: count() }).from(schema.users);
  return { users, page: 1, limit, total };
};
