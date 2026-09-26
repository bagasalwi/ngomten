import { json } from "@sveltejs/kit";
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

export const POST: RequestHandler = async () => {
  return json({ error: "Publishing is disabled. Download rendered files from the content workspace." }, { status: 410 });
};
