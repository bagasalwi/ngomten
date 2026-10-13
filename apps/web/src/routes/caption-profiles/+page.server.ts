import type { PageServerLoad } from "./$types";
import { redirect } from "@sveltejs/kit";
import { db, schema } from "@mokusocial/database";
import { requireAdmin } from "$lib/server/auth";

export const load: PageServerLoad = async ({ locals }) => {
  try { await requireAdmin((locals as any).user || null); } catch { throw redirect(303, "/dashboard"); }
  const profiles = await db.select().from(schema.captionProfiles);
  return { profiles };
};
