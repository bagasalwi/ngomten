import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { count, desc } from "drizzle-orm";
import { getWorkflowProgress } from "$lib/workflow";

export const load: PageServerLoad = async () => {
  const pageSize = 24;
  const [{ total }] = await db.select({ total: count() }).from(schema.contents);
  const contents = await db
    .select()
    .from(schema.contents)
    .orderBy(desc(schema.contents.createdAt))
    .limit(pageSize);

  const outputs = await db.select().from(schema.contentOutputs);
  const outputMap = new Map<string, typeof outputs>();
  for (const out of outputs) {
    outputMap.set(out.contentId, [...(outputMap.get(out.contentId) || []), out]);
  }

  const items = contents.map((p) => ({
    ...p,
    ...getWorkflowProgress(p, outputMap.get(p.id) || []),
  }));

  return {
    contents: items,
    total,
    nextOffset: items.length,
    hasMore: items.length < total,
  };
};
