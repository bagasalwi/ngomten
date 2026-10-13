import { isReelsCard, validateReelsCard, isMusicLyrics, validateMusicLyrics, isHighlight, validateHighlight, isClassicWhiteReels, validateClassicWhiteLayout } from "@mokusocial/template-engine";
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

  if (isReelsCard(body.templateId) || isReelsCard(body.config?.layoutStyle)) {
    const issue = validateReelsCard(body.config || {});
    if (issue) return json({ error: issue }, { status: 400 });
  }
  if (isMusicLyrics(body.templateId) || isMusicLyrics(body.config?.layoutStyle)) {
    const issue = validateMusicLyrics(body.config || {});
    if (issue) return json({ error: issue }, { status: 400 });
  }
  if (isHighlight(body.templateId) || isHighlight(body.config?.layoutStyle)) {
    const issue = validateHighlight(body.config || {});
    if (issue) return json({ error: issue }, { status: 400 });
  }
  if (isClassicWhiteReels(body.templateId) || isClassicWhiteReels(body.config?.layoutStyle)) {
    const issue = validateClassicWhiteLayout(body.config || {});
    if (issue) return json({ error: issue }, { status: 400 });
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
