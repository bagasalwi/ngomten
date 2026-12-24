import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { db, schema, getAiConfig } from "@ngomten/database";
import { AI_NOT_CONFIGURED_MESSAGE } from "@ngomten/shared";
import { workspaceBrand, workspaceCaptionProfile } from "@ngomten/content-engine";
import { newCaptionId, persistManualFacts, saveCurrentCaption } from "$lib/server/caption-save";
import {
  designHeadline,
  captionEngine,
  validateStructuredCaption,
  workspaceHashtag,
  validateCaptionFacts,
  factsFromMetadataRows,
  parseManualFacts,
  mergeFacts,
  type VerifiedFacts,
} from "@ngomten/caption-engine";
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

/**
 * One caption, written inside this request (kept for API callers). The editor uses
 * POST ./generations instead: three options from the worker, so web research plus the AI call
 * never run into Cloudflare's 100 s request limit.
 */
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
  await persistManualFacts(params.id, manualFacts, storedFacts);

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
    brandTopic: brand.topic,
    aiConfig: {
      provider: aiConfig.provider,
      apiBase: aiConfig.apiBaseUrl,
      apiKey: aiConfig.apiKey,
      model: aiConfig.model,
      temperature: aiConfig.temperature,
      maxTokens: aiConfig.maxTokens,
      webSearch: aiConfig.webSearch,
      searchApiKey: aiConfig.searchApiKey,
      fallbackModel: aiConfig.fallbackModel,
    },
  });
  // Never a template caption as if written ("karya ini: …"): no AI answer, nothing saved.
  if (!report.usedAI) return json({ error: report.aiFailure === "unconfigured" ? AI_NOT_CONFIGURED_MESSAGE : "AI tidak menjawab kali ini, jadi caption tidak disimpan. Coba lagi sebentar lagi." }, { status: 503 });
  const captionResult = report.caption;
  const factWarnings = [...report.warnings, ...validateCaptionFacts(captionResult)];

  const id = newCaptionId();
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

  // One transaction (caption, synced designs, content title and stage).
  await saveCurrentCaption(content, newCaption, { headline: designHeadline(captionResult), copyright: captionResult.copyright?.[0] });

  return json({ caption: newCaption }, { status: 201 });
};
