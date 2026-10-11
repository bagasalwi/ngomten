import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { inArray } from "drizzle-orm";
import { EASY_IMAGE_TEMPLATES } from "@mokusocial/template-engine";

/** Saved template defaults, so the template picker previews what a new output will actually look like. */
export const load: PageServerLoad = async () => {
  const rows = await db
    .select({ id: schema.templates.id, defaultConfig: schema.templates.defaultConfig, isActive: schema.templates.isActive })
    .from(schema.templates)
    .where(inArray(schema.templates.id, EASY_IMAGE_TEMPLATES.map((template) => template.id)));
  // "Buat juga" hides templates an admin switched off.
  const inactive = await db.select({ id: schema.templates.id, isActive: schema.templates.isActive }).from(schema.templates);
  return {
    templateDefaults: Object.fromEntries(rows.filter((row) => row.isActive).map((row) => [row.id, row.defaultConfig || {}])) as Record<string, Record<string, any>>,
    inactiveTemplateIds: inactive.filter((row) => !row.isActive).map((row) => row.id),
  };
};
