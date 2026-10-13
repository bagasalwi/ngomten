import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { db, schema } from "@mokusocial/database";
import { eq, desc } from "drizzle-orm";

export const GET: RequestHandler = async ({ params, locals }) => {
  await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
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
