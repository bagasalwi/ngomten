import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { contentEngine } from "@mokusocial/content-engine";
import { eq, desc } from "drizzle-orm";

export const GET: RequestHandler = async ({ params }) => {
  const outputs = await db
    .select()
    .from(schema.contentOutputs)
    .where(eq(schema.contentOutputs.contentId, params.id))
    .orderBy(desc(schema.contentOutputs.createdAt));

  return json({ outputs });
};

export const POST: RequestHandler = async ({ params, request }) => {
  const body = await request.json();

  if (!body.type || !body.name) {
    throw error(400, "Type and name are required");
  }

  const output = await contentEngine.createOutput({
    contentId: params.id,
    type: body.type,
    name: body.name,
    templateId: body.templateId,
    config: body.config,
  });

  return json({ output }, { status: 201 });
};
