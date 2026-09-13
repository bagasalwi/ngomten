import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";

export const load: PageServerLoad = async () => {
  const templates = await db.select().from(schema.templates);
  return { templates };
};
