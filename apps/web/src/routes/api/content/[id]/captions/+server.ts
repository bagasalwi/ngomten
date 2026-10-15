import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { db, schema, getAiConfig } from "@mokusocial/database";
import { workspaceBrand, workspaceCaptionProfile } from "@mokusocial/content-engine";
import {
  captionEngine,
  validateStructuredCaption,
  workspaceHashtag,
  validateCaptionFacts,
  factsFromMetadataRows,
  parseManualFacts,
  mergeFacts,
  usableFact,
  type VerifiedFacts,
} from "@mokusocial/caption-engine";
import { ContentStatus } from "@mokusocial/shared";
import { eq, desc } from "drizzle-orm";

export const GET: RequestHandler = async ({ params, locals }) => {
  await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const captions = await db
    .select()
    .from(schema.captions)
    .where(eq(schema.captions.contentId, params.id))
    .orderBy(desc(schema.captions.createdAt));

  return json({ captions });
};

export const POST: RequestHandler = async ({ params, request, locals }) => {
  const { workspace } = requireWorkspace(locals);
  await contentInWorkspace(params.id, workspace.id);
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
  // The workspace's caption style; the provider settings (key, model, search) stay global.
  const { profile, profileRow } = await workspaceCaptionProfile(workspace.id);
  const brand = await workspaceBrand(workspace.id);
  const trigger = body.trigger || profile.trigger || "";

  // Load configured AI settings
  const aiConfig = await getAiConfig();

  // 1. Facts already stored for this content (manual confirmations, resolved candidates, etc).
  const metadataRows = await db
    .select()
    .from(schema.contentMetadata)
    .where(eq(schema.contentMetadata.contentId, params.id));
  const storedFacts = factsFromMetadataRows(metadataRows);

  // 2. Facts submitted manually via the UI for this generation (highest priority).
  const manualFacts: VerifiedFacts = parseManualFacts(body.verifiedFacts);

  // 3. Persist newly confirmed manual facts, skipping values unchanged from the latest stored row.
  const newMetadataRows: (typeof schema.contentMetadata.$inferInsert)[] = [];
  const nowIso = new Date();
  const maybeInsert = (key: string, category: string, value: string | undefined, existing?: string) => {
    if (!value || value === existing) return;
    newMetadataRows.push({
      id: `cmd_${Date.now()}_${key}_${Math.random().toString(36).slice(2, 6)}`,
      contentId: params.id,
      category,
      key,
      value,
      sourceName: "manual",
      confidence: 1,
      verifiedAt: nowIso,
      createdAt: nowIso,
    } as typeof schema.contentMetadata.$inferInsert);
  };
  maybeInsert("title", "production", manualFacts.title?.value, usableFact(storedFacts.title));
  maybeInsert("studio", "production", manualFacts.studio?.value, usableFact(storedFacts.studio));
  maybeInsert("genre_status", "production", manualFacts.genreStatus?.value, usableFact(storedFacts.genreStatus));
  maybeInsert("release_date", "production", manualFacts.release?.value, usableFact(storedFacts.release));
  maybeInsert("format", "production", manualFacts.format?.value, usableFact(storedFacts.format));
  if (manualFacts.entityType) {
    maybeInsert("entity_type", "production", manualFacts.entityType, storedFacts.entityType);
  }
  if (manualFacts.copyright?.length) {
    const joined = manualFacts.copyright.map((c) => c.value).join(" | ");
    const existingCopyright = (storedFacts.copyright ?? []).map((c) => c.value).join(" | ");
    maybeInsert("copyright", "legal", joined, existingCopyright || undefined);
  }
  if (newMetadataRows.length) {
    await db.insert(schema.contentMetadata).values(newMetadataRows);
  }

  const verifiedFacts = mergeFacts(manualFacts, storedFacts);
  const titleHint = manualFacts.title?.value ?? storedFacts.title?.value;

  // Generate the structured caption with the workspace's caption profile, grounded in verified facts.
  const report = await captionEngine.generateDetailed({
    context,
    trigger,
    sourceText: content.sourceText || undefined,
    // Sent separately so the "utamakan konteks" option survives custom notes.
    additionalInstruction: body.additionalInstruction,
    customNotes: body.customNotes,
    verifiedFacts,
    titleHint,
    fallbackTitle: content.title || undefined,
    useAI: true,
    profile,
    brandHashtag: workspaceHashtag(workspace.slug),
    brandCategory: brand.category,
    aiConfig: {
      apiBase: aiConfig.apiBaseUrl,
      apiKey: aiConfig.apiKey,
      model: aiConfig.model,
      temperature: aiConfig.temperature,
      maxTokens: aiConfig.maxTokens,
      webSearch: aiConfig.webSearch,
      searchApiKey: aiConfig.searchApiKey,
    },
  });
  const captionResult = report.caption;
  const factWarnings = [...report.warnings, ...validateCaptionFacts(captionResult)];

  const id = `cap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const newCaption = {
    id,
    contentId: params.id,
    profileId: profileRow?.id ?? null,
    profileVersion: profileRow?.version ?? null,
    inputContext: context,
    structuredContent: captionResult,
    renderedContent: captionResult.renderedCaption,
    generationMetadata: {
      trigger,
      validation: validateStructuredCaption(captionResult, { disclaimer: profile.disclaimer }),
      factsUsed: report.facts,
      factWarnings,
      usedAI: report.usedAI,
      // verified vs grounded vs research_unverified vs editorial_fallback, per field
      metadataProvenance: report.provenance,
      researchFacts: report.researchFacts,
      research: report.research,
      editorialFallback: report.editorialFallback,
      // Google Search sources (Gemini grounding) and unsourced copyright lines offered as suggestions.
      webSources: report.webGrounding?.sources,
      webQueries: report.webGrounding?.queries,
      copyrightSuggestions: report.copyrightSuggestions,
      provider: aiConfig.provider,
      model: aiConfig.model,
      // Deterministic main tags (entityType policy, never AI output).
      tags: report.tags,
      category: report.category,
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
