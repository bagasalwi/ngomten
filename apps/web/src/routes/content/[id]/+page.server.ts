import { articleSourceFor } from "$lib/server/article-source";
import { templateUsageCounts } from "$lib/server/template-usage";
import { orderByUsage } from "$lib/template-usage";
import { loadContentBrief } from "$lib/server/content-brief";
import type { PageServerLoad } from "./$types";
import { db, getAiConfig, schema } from "@mokusocial/database";
import { webSearchRoute } from "@mokusocial/caption-engine/src/web-search";
import { eq, desc, asc, inArray } from "drizzle-orm";
import { SOCIAL_ACCOUNT_PUBLIC_FIELDS } from "$lib/server/social-accounts";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { listWorkspaceTemplates, workspaceCaptionProfile } from "@mokusocial/content-engine";
import { listLayerTemplates } from "$lib/server/layer-templates";
import { loadCaptionPanelState } from "$lib/server/caption-style";
import { listDownloads } from "$lib/server/content-downloads";
import { activityContext } from "$lib/server/activity-context";
import { workspacePrefs } from "$lib/server/workspace-prefs";

export const load: PageServerLoad = async ({ params, locals }) => {
  const { user, workspace, membership } = requireWorkspace(locals);
  // Another workspace's content is "not found", exactly like a missing id.
  const content = await contentInWorkspace(params.id, workspace.id);

  const outputs = await db
    .select()
    .from(schema.contentOutputs)
    .where(eq(schema.contentOutputs.contentId, params.id))
    .orderBy(desc(schema.contentOutputs.createdAt));

  // Only load slides belonging to this content; empty output IDs produce no rows.
  const slides = await db
    .select()
    .from(schema.carouselSlides)
    .where(inArray(schema.carouselSlides.outputId, outputs.map((output) => output.id)))
    .orderBy(asc(schema.carouselSlides.position));

  const assets = await db
    .select()
    .from(schema.mediaAssets)
    .where(eq(schema.mediaAssets.contentId, params.id))
    .orderBy(desc(schema.mediaAssets.createdAt));

  const captions = await db
    .select()
    .from(schema.captions)
    .where(eq(schema.captions.contentId, params.id))
    .orderBy(desc(schema.captions.createdAt));

  const metadata = await db
    .select()
    .from(schema.contentMetadata)
    .where(eq(schema.contentMetadata.contentId, params.id));

  const approvals = await db
    .select()
    .from(schema.approvals)
    .where(eq(schema.approvals.contentId, params.id))
    .orderBy(desc(schema.approvals.approvedAt));

  const publications = await db
    .select()
    .from(schema.publications)
    .where(eq(schema.publications.contentId, params.id))
    .orderBy(desc(schema.publications.createdAt));

  const auditLogs = await db
    .select()
    .from(schema.auditLogs)
    .where(eq(schema.auditLogs.entityId, params.id))
    .orderBy(desc(schema.auditLogs.createdAt));

  // The catalogue with this workspace's defaults (editors read template.defaultConfig).
  // "Sering dipakai" first in every picker, the rest in the workspace's order.
  const templateUsage = await templateUsageCounts(workspace.id);
  const templates = orderByUsage(await listWorkspaceTemplates(workspace.id), (template) => template.id, templateUsage);
  // Template builder designs: single images can switch to one in the editor.
  const layerTemplates = await listLayerTemplates(workspace.id);
  const socialAccounts = await db.select(SOCIAL_ACCOUNT_PUBLIC_FIELDS).from(schema.socialAccounts).where(eq(schema.socialAccounts.workspaceId, workspace.id));
  const prefs = await workspacePrefs(workspace.id);
  const aiConfig = await getAiConfig();

  return {
    content,
    outputs,
    slides,
    assets,
    captions,
    metadata,
    approvals,
    publications,
    auditLogs,
    downloads: await listDownloads(content.id, outputs),
    activity: await activityContext(auditLogs),
    // What a finished render's main button is (Download unless the workspace chose Publikasikan).
    primaryActionAfterRender: prefs.primaryActionAfterRender,
    // Caption pertama: "choose" opens the first caption's three options at the top of the Caption panel.
    firstCaption: prefs.firstCaption,
    // Where a caption's web search goes now: "Sumber fakta" says why a caption has no sources.
    webSearchRoute: webSearchRoute({ webSearch: aiConfig.webSearch, apiBaseUrl: aiConfig.apiBaseUrl, model: aiConfig.model, hasSearchApiKey: Boolean(aiConfig.searchApiKey) }),
    templates,
    templateUsage,
    layerTemplates,
    socialAccounts,
    // Content from a website article: its site name ("Variety") offered as the slides' Sumber.
    articleSource: await articleSourceFor(content.id),
    // Bedah: what was taken from the source article, apart from the caption (tab Sumber).
    brief: await loadContentBrief(content.id),
    // The workspace caption profile's trigger word, shown in the caption form.
    captionTrigger: (await workspaceCaptionProfile(workspace.id)).profile.trigger || "",
    // The caption panel's remembered style ("Ingat gaya ini") and its latest "Buat 3 pilihan" run.
    captionPanel: await loadCaptionPanelState(workspace.id, content.id),
    // Easy review or full editor: the user's remembered choice, else creators easy, admins full.
  };
};
