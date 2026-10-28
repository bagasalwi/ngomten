/**
 * The share target (/share): what kind of link was shared, which outputs it may start with, and
 * the workspace's usual reel template. Creating the content goes through POST /api/content, the
 * same path as Buat konten → Link.
 */
import { listWorkspaceTemplates } from "@mokusocial/content-engine";
import { DISABLED_VIDEO_PLATFORM_MESSAGE, articleLink, isVideoPlatformDisabled, parseVideoLink, siteNameFromUrl } from "@mokusocial/shared";
import { listLayerTemplates } from "$lib/server/layer-templates";
import { templateUsageCounts } from "$lib/server/template-usage";
import { frequentTemplateIds, orderByUsage, type TemplateUsage } from "$lib/template-usage";
import { OUTPUT_FORMATS, defaultOutputPlan, templatesForFormat, type OutputFormat, type OutputRequest, type WorkspaceTemplateChoice } from "$lib/output-formats";

export type SharedLinkKind = "x" | "tiktok" | "facebook" | "youtube" | "article" | "unsupported";

export interface SharedLink {
  url: string;
  kind: SharedLinkKind;
  /** "Post X", "Video TikTok", "Artikel · Variety". */
  label: string;
  /** Why it cannot be used (YouTube is off, Instagram and profiles are not posts). */
  problem?: string;
}

const KIND_LABEL: Record<Exclude<SharedLinkKind, "article" | "unsupported">, string> = { x: "Post X", tiktok: "Video TikTok", facebook: "Video Facebook", youtube: "Video YouTube" };
export const UNSUPPORTED_LINK_MESSAGE = "Link ini belum bisa dipakai. Bagikan satu post atau video dari X, TikTok, atau Facebook, atau link artikel.";

export function classifySharedLink(value: string): SharedLink {
  const video = parseVideoLink(value);
  if (video) {
    return { url: video.url, kind: video.platform, label: KIND_LABEL[video.platform], ...(isVideoPlatformDisabled(video) ? { problem: DISABLED_VIDEO_PLATFORM_MESSAGE } : {}) };
  }
  const article = articleLink(value);
  if (article) return { url: article, kind: "article", label: `Artikel · ${siteNameFromUrl(article) || new URL(article).hostname.replace(/^www\./, "")}` };
  let host = "";
  try { host = new URL(value).hostname.replace(/^www\./, ""); } catch { /* not a URL */ }
  return { url: value, kind: "unsupported", label: host || "Link", problem: UNSUPPORTED_LINK_MESSAGE };
}

/** The workspace's usual reel template: its most used ("Sering dipakai") video template still offered. */
export function usualTemplate(usage: TemplateUsage, choiceIds: string[]): string | undefined {
  return frequentTemplateIds(usage).find((id) => choiceIds.includes(id));
}

export interface OutputChoiceGroup { format: OutputFormat; label: string; templates: Array<{ id: string; name: string }> }

export const outputChoiceValue = (request: OutputRequest) => `${request.format}:${request.templateId}`;
export function parseOutputChoice(value: unknown): OutputRequest | null {
  const [format, ...rest] = String(value || "").split(":");
  const templateId = rest.join(":");
  return OUTPUT_FORMATS.some((option) => option.id === format) && templateId ? { format: format as OutputFormat, templateId } : null;
}

/** The choices for a shared link and the one it starts with. */
export async function shareOutputChoices(workspaceId: string, link: SharedLink): Promise<{ groups: OutputChoiceGroup[]; selected: string; workspaceTemplates: WorkspaceTemplateChoice[] }> {
  const [templates, layerTemplates, usage] = await Promise.all([listWorkspaceTemplates(workspaceId), listLayerTemplates(workspaceId), templateUsageCounts(workspaceId)]);
  const workspaceTemplates = templates.map(({ id, name, isActive }) => ({ id, name, isActive }));
  const layers = layerTemplates.map((template) => ({ id: template.id, name: template.name, pages: 1 + (template.doc.pages?.length ?? 0), format: template.doc.format }));
  // An article has no video: it starts as a carousel (Bedah fills its pages).
  const formats: OutputFormat[] = link.kind === "article" ? ["carousel", "single"] : ["video", "carousel", "single"];
  // Like every template picker: the most used ones first ("Sering dipakai").
  const groups = formats
    .map((format) => ({ format, label: OUTPUT_FORMATS.find((option) => option.id === format)!.label, templates: orderByUsage(templatesForFormat(format, workspaceTemplates, layers), (template) => template.id, usage) }))
    .filter((group) => group.templates.length > 0);
  const plain = defaultOutputPlan(link.kind === "article" ? "article" : "video", "single", undefined, workspaceTemplates)[0];
  let selected = plain ? outputChoiceValue(plain) : "";
  if (link.kind !== "article") {
    const videoIds = groups.find((group) => group.format === "video")?.templates.map((template) => template.id) ?? [];
    const usual = usualTemplate(usage, videoIds);
    if (usual) selected = outputChoiceValue({ format: "video", templateId: usual });
  }
  if (!groups.some((group) => group.templates.some((template) => outputChoiceValue({ format: group.format, templateId: template.id }) === selected))) {
    const first = groups[0]?.templates[0];
    selected = first ? outputChoiceValue({ format: groups[0].format, templateId: first.id }) : "";
  }
  return { groups, selected, workspaceTemplates };
}

/**
 * The `outputs` of POST /api/content for a choice. A post or video link whose choice is the
 * plain default sends none, exactly like Buat konten (the worker then picks the reel or, for a
 * post with only photos, an image draft). An article always sends its plan.
 */
export function outputsForChoice(link: SharedLink, choice: OutputRequest | null, workspaceTemplates: WorkspaceTemplateChoice[]): OutputRequest[] | undefined {
  if (!choice) return undefined;
  if (link.kind === "article") return [choice];
  const plain = defaultOutputPlan("video", "single", undefined, workspaceTemplates)[0];
  return plain && plain.format === choice.format && plain.templateId === choice.templateId ? undefined : [choice];
}
