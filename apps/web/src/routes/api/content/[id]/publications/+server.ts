import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq, desc } from "drizzle-orm";

export const GET: RequestHandler = async ({ params }) => {
  const publications = await db
    .select()
    .from(schema.publications)
    .where(eq(schema.publications.contentId, params.id))
    .orderBy(desc(schema.publications.createdAt));

  return json({ publications });
};

export const POST: RequestHandler = async ({ params, request }) => {
  const body = await request.json();

  if (!body.outputId || !body.socialAccountId || !body.platform) {
    throw error(400, "outputId, socialAccountId, and platform are required");
  }

  const id = `pub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const publication = {
    id,
    contentId: params.id,
    outputId: body.outputId,
    captionId: body.captionId || null,
    socialAccountId: body.socialAccountId,
    platform: body.platform,
    status: body.scheduledAt ? "scheduled" : "pending",
    scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : null,
    settings: body.settings || {},
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  await db.insert(schema.publications).values(publication);

  return json({ publication }, { status: 201 });
};
