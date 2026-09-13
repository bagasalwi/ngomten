import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";

export const load: PageServerLoad = async () => {
  const profiles = await db.select().from(schema.captionProfiles);
  return { profiles };
};
