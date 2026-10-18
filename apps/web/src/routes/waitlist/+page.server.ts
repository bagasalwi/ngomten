import type { PageServerLoad } from "./$types";
import { redirect } from "@sveltejs/kit";
import { db, schema } from "@mokusocial/database";
import { count, desc } from "drizzle-orm";
import { requireAdmin } from "$lib/server/auth";
import { markWaitlistSeen, waitlistSeenAt } from "$lib/server/waitlist";

/** App Admin: the emails left on the landing page, newest first. */
export const load: PageServerLoad = async ({ locals }) => {
  let userId = "";
  try { userId = (await requireAdmin((locals as any).user || null)).id; } catch { throw redirect(303, "/dashboard"); }
  // Rows newer than the last visit are marked "Baru"; opening the page clears the sidebar badge.
  const seenAt = await waitlistSeenAt(userId);
  const signups = await db.select().from(schema.waitlistSignups).orderBy(desc(schema.waitlistSignups.createdAt)).limit(1000);
  const [{ total }] = await db.select({ total: count() }).from(schema.waitlistSignups);
  await markWaitlistSeen(userId);
  return { signups: signups.map((row) => ({ ...row, createdAt: row.createdAt.toISOString(), isNew: !seenAt || row.createdAt > seenAt })), total };
};
