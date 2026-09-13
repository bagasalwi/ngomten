import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";

export const PATCH: RequestHandler = async ({ params, request }) => {
  const body = await request.json();

  await db
    .update(schema.captions)
    .set({
      renderedContent: body.renderedContent,
      structuredContent: body.structuredContent || undefined,
    })
    .where(eq(schema.captions.id, params.id));

  const [updated] = await db
    .select()
    .from(schema.captions)
    .where(eq(schema.captions.id, params.id));

  return json({ caption: updated });
};
