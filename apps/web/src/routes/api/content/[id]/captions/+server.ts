import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema, getAiConfig } from "@mokusocial/database";
import { captionEngine, renderMokulturCaption, validateMokulturCaption } from "@mokusocial/caption-engine";
import { ContentStatus } from "@mokusocial/shared";
import { eq, desc } from "drizzle-orm";

export const GET: RequestHandler = async ({ params }) => {
  const captions = await db
    .select()
    .from(schema.captions)
    .where(eq(schema.captions.contentId, params.id))
    .orderBy(desc(schema.captions.createdAt));

  return json({ captions });
};

export const POST: RequestHandler = async ({ params, request, locals }) => {
  const currentUser = (locals as any).user;
  if (!currentUser?.id) throw error(401, "Unauthorized");
  const body = await request.json().catch(() => ({}));
  const [content] = await db
    .select()
    .from(schema.contents)
    .where(eq(schema.contents.id, params.id))
    .limit(1);

  if (!content) throw error(404, "Content not found");

  const context = body.context || content.context || content.sourceText || content.title;
  const trigger = body.trigger || "MOKULTUR CAPTION";

  // Load configured AI settings
  const aiConfig = await getAiConfig();

  // Generate structured caption using MOKULTUR CAPTION engine
  const captionResult = await captionEngine.generate({
    context,
    trigger,
    sourceText: content.sourceText || undefined,
    additionalInstruction: body.additionalInstruction,
    customNotes: body.customNotes || body.additionalInstruction,
    useAI: true,
    aiConfig: {
      apiBase: aiConfig.apiBaseUrl,
      apiKey: aiConfig.apiKey,
      model: aiConfig.model,
      temperature: aiConfig.temperature,
      maxTokens: aiConfig.maxTokens,
      systemPrompt: aiConfig.systemPrompt,
    },
  });

  const id = `cap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const newCaption = {
    id,
    contentId: params.id,
    profileId: "cap_prof_mokultur",
    profileVersion: 1,
    inputContext: context,
    structuredContent: captionResult,
    renderedContent: captionResult.renderedCaption,
    generationMetadata: {
      trigger,
      validation: validateMokulturCaption(captionResult),
    },
    createdBy: currentUser.id,
    createdAt: new Date(),
  };

  await db.insert(schema.captions).values(newCaption);
  const outputs = await db
    .select()
    .from(schema.contentOutputs)
    .where(eq(schema.contentOutputs.contentId, params.id));

  // Auto-sync AI headline and copyright to any draft outputs
  if (captionResult.headline) {
    for (const out of outputs) {
      const cfg = (out.config || {}) as Record<string, any>;
      const isRawTweet =
        !cfg.headline ||
        cfg.headline.includes("🗣") ||
        cfg.headline.includes("he said the word") ||
        cfg.headline === "JUDUL BERITA UTAMA" ||
        cfg.headline === content.title;

      await db
        .update(schema.contentOutputs)
        .set({
          config: {
            ...cfg,
            headline: isRawTweet ? captionResult.headline : cfg.headline,
            source: captionResult.copyright?.[0] || cfg.source,
          },
          updatedAt: new Date(),
        })
        .where(eq(schema.contentOutputs.id, out.id));
    }
  }

  const hasVideo = outputs.some((output) => output.type === "video");
  await db
    .update(schema.contents)
    .set({
      title: captionResult.headline || content.title,
      contentStatus: hasVideo ? ContentStatus.EDITING : ContentStatus.CAPTION_READY,
      updatedAt: new Date(),
    })
    .where(eq(schema.contents.id, params.id));

  return json({ caption: newCaption }, { status: 201 });
};
