import { db, schema } from "@mokusocial/database";
import { and, count, eq, gt, isNotNull } from "drizzle-orm";
import { TEMPLATE_USAGE_DAYS, type TemplateUsage } from "$lib/template-usage";

/** How many outputs of each template this workspace made in the last TEMPLATE_USAGE_DAYS days. */
export async function templateUsageCounts(workspaceId: string): Promise<TemplateUsage> {
  const since = new Date(Date.now() - TEMPLATE_USAGE_DAYS * 86_400_000);
  const rows = await db.select({ templateId: schema.contentOutputs.templateId, uses: count() })
    .from(schema.contentOutputs).innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId))
    .where(and(eq(schema.contents.workspaceId, workspaceId), gt(schema.contentOutputs.createdAt, since), isNotNull(schema.contentOutputs.templateId)))
    .groupBy(schema.contentOutputs.templateId);
  return Object.fromEntries(rows.filter((row) => row.templateId).map((row) => [row.templateId as string, Number(row.uses)]));
}
