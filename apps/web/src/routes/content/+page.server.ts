import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { desc } from "drizzle-orm";

export const load: PageServerLoad = async () => {
  const contents = await db
    .select()
    .from(schema.contents)
    .orderBy(desc(schema.contents.createdAt));

  const outputs = await db.select().from(schema.contentOutputs);
  const outputCountMap = new Map<string, number>();
  for (const out of outputs) {
    outputCountMap.set(out.contentId, (outputCountMap.get(out.contentId) || 0) + 1);
  }

  const items = contents.map((p) => ({
    ...p,
    outputCount: outputCountMap.get(p.id) || 0,
  }));

  return { contents: items };
};
