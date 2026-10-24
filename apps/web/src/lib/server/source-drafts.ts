import { contentEngine, isTemplateEnabledInWorkspace, markSourceDraftCreated, sourceDraftDuplicates, sourceDraftsInWorkspace } from "@mokusocial/content-engine";
import { itemToContentRequest } from "@mokusocial/source-adapters";
import { JobType, siteNameFromUrl } from "@mokusocial/shared";
import { parseOutputRequests, type OutputRequest } from "$lib/output-formats";
import { buildRequestedOutputInputs, withSourceCredit } from "./output-plan";

export const MAX_DRAFTS_PER_REQUEST = 10;
const MAX_RELATED = 8;

export interface DraftToContentResult { id: string; contentId?: string; created?: boolean; error?: string }

/**
 * What the person chose in the "Jadikan konten" dialog: the template(s) to start with and whether
 * to Bedah the article (read it, check it on the web, fill the pages and a brief with AI).
 */
export interface DraftPlan { outputs: OutputRequest[]; bedah: boolean; related?: string[] }

/** The dialog's choice, checked: image formats only, templates this workspace has switched on. */
export async function readDraftPlan(body: any, workspaceId: string): Promise<DraftPlan | { error: string }> {
  // "Topik ramai": other drafts on the subject, more for Bedah and the caption to go on.
  const related = Array.isArray(body?.related) ? body.related.filter((id: unknown): id is string => typeof id === "string" && /^smi_[\w-]{8,64}$/.test(id)).slice(0, MAX_RELATED) : [];
  if (body?.outputs === undefined) return { outputs: [], bedah: false, related };
  const parsed = parseOutputRequests(body.outputs);
  if (parsed.error !== undefined) return { error: parsed.error };
  const outputs = parsed.requests.filter((request) => request.format !== "video");
  for (const request of outputs) {
    if (!(await isTemplateEnabledInWorkspace(workspaceId, request.templateId))) return { error: "Template yang dipilih sedang tidak aktif." };
  }
  return { outputs, bedah: body.bedah !== false, related };
}

/**
 * Draft sumber items become content as a feed source would make them (a link that imports like
 * "Dari link", or text from the title and summary), created by the person who picked them.
 * With a plan, the chosen templates start right away (pages credited to the article's site) and a
 * feed article is first read by Bedah (CONTENT_BEDAH), which hands over to the usual processing.
 */
export async function draftsToContent(ids: string[], workspaceId: string, userId: string, plan: DraftPlan = { outputs: [], bedah: false }, author = ""): Promise<DraftToContentResult[]> {
  const rows = await sourceDraftsInWorkspace(ids.slice(0, MAX_DRAFTS_PER_REQUEST), workspaceId);
  const results: DraftToContentResult[] = [];
  for (const id of ids.slice(0, MAX_DRAFTS_PER_REQUEST)) {
    const row = rows.find(({ item }) => item.id === id);
    if (!row) { results.push({ id, error: "Draft tidak ditemukan." }); continue; }
    const { item, monitor } = row;
    if (item.contentId && (item.status === "created" || item.status === "existing")) { results.push({ id, contentId: item.contentId, created: false }); continue; }
    try {
      const request = itemToContentRequest(monitor.kind, {
        key: item.itemKey, url: item.url ?? undefined, title: item.title || item.url || "Tanpa judul",
        summary: item.summary ?? undefined, publishedAt: item.publishedAt ?? undefined,
      }, monitor.options as Record<string, any>);
      // The same story from other sites (grouped drafts): credited too, a wider base for the caption and Bedah.
      const others = (await sourceDraftDuplicates([item.id])).filter((other) => other.url);
      if (others.length && request.sourceType === "text") {
        request.sourceText = `${request.sourceText}\n\n${others.map((other) => `Juga diberitakan: ${other.source} — ${other.url}`).join("\n")}`;
      }
      // Other headlines on the subject ("Topik ramai"), from this workspace's drafts.
      const related = (await sourceDraftsInWorkspace((plan.related || []).filter((other) => other !== item.id && !others.some((same) => same.id === other)), workspaceId))
        .filter(({ item: other }) => other.title);
      if (related.length && request.sourceType === "text") {
        request.sourceText = `${request.sourceText}\n\n${related.map(({ item: other, monitor: site }) => `Berita terkait: ${site.label} — ${other.title}${other.url ? ` (${other.url})` : ""}`).join("\n")}`;
      }
      const planned = plan.outputs.length > 0;
      const result = await contentEngine.createFromSource({ ...request, workspaceId, createdBy: userId, ...(planned ? { enqueueProcessing: false } : {}) });
      await markSourceDraftCreated(item.id, result.content.id);
      if (planned && result.created) {
        const siteName = monitor.kind === "rss" ? siteNameFromUrl(item.url) : "";
        const inputs = buildRequestedOutputInputs({ contentId: result.content.id, requests: plan.outputs, title: item.title || "", summary: "", author });
        for (const input of inputs) await contentEngine.createOutput(withSourceCredit(input, siteName || undefined));
        // A feed article is read first (Bedah); links and the rest go straight to processing.
        const bedah = plan.bedah && monitor.kind === "rss" && request.sourceType === "text";
        await contentEngine.enqueueJob(bedah ? JobType.CONTENT_BEDAH : JobType.CONTENT_PROCESS, { contentId: result.content.id });
      }
      results.push({ id, contentId: result.content.id, created: result.created });
    } catch (error) {
      results.push({ id, error: (error instanceof Error ? error.message : String(error)).slice(0, 300) || "Konten gagal dibuat." });
    }
  }
  return results;
}
