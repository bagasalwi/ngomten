import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { metadataResolver } from "@mokusocial/caption-engine";
import { eq } from "drizzle-orm";

export const GET: RequestHandler = async ({ params }) => {
  const metadata = await db
    .select()
    .from(schema.contentMetadata)
    .where(eq(schema.contentMetadata.contentId, params.id));

  return json({ metadata });
};

export const POST: RequestHandler = async ({ params, request }) => {
  const body = await request.json().catch(() => ({}));
  const [content] = await db
    .select()
    .from(schema.contents)
    .where(eq(schema.contents.id, params.id))
    .limit(1);

  if (!content) throw error(404, "Content not found");

  const query = body.query || content.title;
  const res = await metadataResolver.resolve(query);

  const entries = [
    {
      id: `cmd_${Date.now()}_studio`,
      contentId: params.id,
      category: "production",
      key: "studio",
      value: res.studio,
      confidence: res.confidence,
    },
    {
      id: `cmd_${Date.now()}_release`,
      contentId: params.id,
      category: "production",
      key: "release_date",
      value: res.release,
      confidence: res.confidence,
    },
    {
      id: `cmd_${Date.now()}_copyright`,
      contentId: params.id,
      category: "legal",
      key: "copyright",
      value: res.copyright.join(" | "),
      confidence: res.confidence,
    },
  ];

  await db.insert(schema.contentMetadata).values(entries);

  return json({ metadata: entries });
};
