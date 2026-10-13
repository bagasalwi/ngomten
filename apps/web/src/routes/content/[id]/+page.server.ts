import type { PageServerLoad } from "./$types";
import { error } from "@sveltejs/kit";
import { db, schema } from "@mokusocial/database";
import { eq, desc, asc, inArray } from "drizzle-orm";
import { SOCIAL_ACCOUNT_PUBLIC_FIELDS } from "$lib/server/social-accounts";

export const load: PageServerLoad = async ({ params }) => {
  const [content] = await db
    .select()
    .from(schema.contents)
    .where(eq(schema.contents.id, params.id))
    .limit(1);

  if (!content) throw error(404, "Content not found");

  const outputs = await db
    .select()
    .from(schema.contentOutputs)
    .where(eq(schema.contentOutputs.contentId, params.id))
    .orderBy(desc(schema.contentOutputs.createdAt));

  // Only load slides belonging to this content; empty output IDs produce no rows.
  const slides = await db
    .select()
    .from(schema.carouselSlides)
    .where(inArray(schema.carouselSlides.outputId, outputs.map((output) => output.id)))
    .orderBy(asc(schema.carouselSlides.position));

  const assets = await db
    .select()
    .from(schema.mediaAssets)
    .where(eq(schema.mediaAssets.contentId, params.id))
    .orderBy(desc(schema.mediaAssets.createdAt));

  const captions = await db
    .select()
    .from(schema.captions)
    .where(eq(schema.captions.contentId, params.id))
    .orderBy(desc(schema.captions.createdAt));

  const metadata = await db
    .select()
    .from(schema.contentMetadata)
    .where(eq(schema.contentMetadata.contentId, params.id));

  const approvals = await db
    .select()
    .from(schema.approvals)
    .where(eq(schema.approvals.contentId, params.id))
    .orderBy(desc(schema.approvals.approvedAt));

  const publications = await db
    .select()
    .from(schema.publications)
    .where(eq(schema.publications.contentId, params.id))
    .orderBy(desc(schema.publications.createdAt));

  const auditLogs = await db
    .select()
    .from(schema.auditLogs)
    .where(eq(schema.auditLogs.entityId, params.id))
    .orderBy(desc(schema.auditLogs.createdAt));

  const templates = await db.select().from(schema.templates);
  const socialAccounts = await db.select(SOCIAL_ACCOUNT_PUBLIC_FIELDS).from(schema.socialAccounts);

  return {
    content,
    outputs,
    slides,
    assets,
    captions,
    metadata,
    approvals,
    publications,
    auditLogs,
    templates,
    socialAccounts,
  };
};
