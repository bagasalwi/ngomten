import type { PageServerLoad } from "./$types";
import { redirect } from "@sveltejs/kit";
import { db, schema } from "@mokusocial/database";
import { count, desc } from "drizzle-orm";
import { requireAdmin } from "$lib/server/auth";

/** App Admin: the emails left on the landing page, newest first. */
export const load: PageServerLoad = async ({ locals }) => {
  try { await requireAdmin((locals as any).user || null); } catch { throw redirect(303, "/dashboard"); }
  const signups = await db.select().from(schema.waitlistSignups).orderBy(desc(schema.waitlistSignups.createdAt)).limit(1000);
  const [{ total }] = await db.select({ total: count() }).from(schema.waitlistSignups);
  return { signups: signups.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })), total };
};
