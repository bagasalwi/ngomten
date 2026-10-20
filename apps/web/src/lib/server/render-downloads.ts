import { db, schema } from "@mokusocial/database";
import { and, asc, eq, inArray } from "drizzle-orm";

/**
 * The finished files of an output: its active render batch (legacy renders without an active id
 * use their newest batch), slides in order, one file for a video. The content list's download
 * menu and /api/outputs/<id>/download share it.
 */
export interface RenderFile {
  storageKey: string;
  /** "<content title> - <output name>.mp4", for a download on its own. */
  filename: string;
  /** "<output name>.mp4", inside a folder named after the content (bulk ZIP). */
  shortName: string;
  mimeType: string;
}
export interface OutputDownload {
  outputId: string;
  name: string;
  kind: "video" | "carousel" | "image";
  /** Base filename: the content title and the output name. */
  fileStem: string;
  /** Edited after the render: the file is what was rendered, not the current design. */
  stale: boolean;
  files: RenderFile[];
}

type OutputRow = { id: string; contentId: string; contentTitle: string | null; name: string | null; type: string; status: string | null; activeRenderId: string | null; config: unknown; createdAt: Date | null };
type AssetRow = { outputId: string | null; renderId: string | null; position: number | null; storageKey: string; mimeType: string; type: string; originalFilename: string | null; createdAt: Date | null };

/** Safe base filename from an output name. */
export function fileStem(name: string, fallback: string): string {
  const stem = name.replace(/\.(mp4|webm|png|jpe?g|zip)$/i, "").normalize("NFKC")
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/g, "").slice(0, 120).trim();
  return stem || fallback;
}

function downloadsFor(output: OutputRow, assets: AssetRow[]): OutputDownload | null {
  const renders = assets.filter((asset) => asset.outputId === output.id);
  if (!renders.length) return null;
  const newest = [...renders].sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))[0];
  const renderId = output.activeRenderId || newest.renderId;
  const active = renders.filter((asset) => !renderId || asset.renderId === renderId).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  if (!active.length) return null;
  const isVideo = output.type === "video";
  const config = (output.config || {}) as Record<string, unknown>;
  const kind = isVideo ? "video" : config.imageMode === "single" || active.length === 1 ? "image" : "carousel";
  // "<content title> - <output name>": downloads from the list stay apart in a folder.
  const title = fileStem(output.contentTitle || "", "").slice(0, 80).trim();
  const stem = fileStem([title, output.name || ""].filter(Boolean).join(" - "), `${isVideo ? "video" : "slide"}-${output.id}`);
  const chosen = isVideo ? active.slice(0, 1) : active;
  const short = fileStem(output.name || "", isVideo ? "Video" : "Slide");
  const files = chosen.map((asset, index) => {
    const ext = asset.mimeType === "video/webm" ? "webm" : asset.mimeType === "video/mp4" || asset.type === "video" ? "mp4" : asset.mimeType === "image/jpeg" ? "jpg" : "png";
    const suffix = chosen.length > 1 ? ` ${String(index + 1).padStart(2, "0")}.${ext}` : `.${ext}`;
    return { storageKey: asset.storageKey, filename: `${stem}${suffix}`, shortName: `${short}${suffix}`, mimeType: asset.mimeType };
  });
  return { outputId: output.id, name: output.name || stem, fileStem: stem, kind, stale: output.status !== "rendered", files };
}

const outputColumns = {
  id: schema.contentOutputs.id, contentId: schema.contentOutputs.contentId, contentTitle: schema.contents.title, name: schema.contentOutputs.name, type: schema.contentOutputs.type,
  status: schema.contentOutputs.status, activeRenderId: schema.contentOutputs.activeRenderId, config: schema.contentOutputs.config, createdAt: schema.contentOutputs.createdAt,
};
const assetColumns = {
  outputId: schema.mediaAssets.outputId, renderId: schema.mediaAssets.renderId, position: schema.mediaAssets.position, storageKey: schema.mediaAssets.storageKey,
  mimeType: schema.mediaAssets.mimeType, type: schema.mediaAssets.type, originalFilename: schema.mediaAssets.originalFilename, createdAt: schema.mediaAssets.createdAt,
};

/** The render files of these outputs (every batch; downloadsFor picks the active one). */
function renderAssets(outputIds: string[]): Promise<AssetRow[]> {
  if (!outputIds.length) return Promise.resolve([]);
  return db.select(assetColumns).from(schema.mediaAssets)
    .where(and(inArray(schema.mediaAssets.outputId, outputIds), eq(schema.mediaAssets.role, "render")));
}

/** Downloads per content id (only outputs that have render files), oldest output first. */
export async function contentDownloads(contentIds: string[]): Promise<Map<string, OutputDownload[]>> {
  const result = new Map<string, OutputDownload[]>();
  if (!contentIds.length) return result;
  const outputs = await db.select(outputColumns).from(schema.contentOutputs)
    .innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId))
    .where(inArray(schema.contentOutputs.contentId, contentIds)).orderBy(asc(schema.contentOutputs.createdAt));
  const assets = await renderAssets(outputs.map((output) => output.id));
  for (const output of outputs) {
    const download = downloadsFor(output, assets);
    if (download) result.set(output.contentId, [...(result.get(output.contentId) || []), download]);
  }
  return result;
}

/** One output's download (null without render files). */
export async function outputDownload(outputId: string): Promise<OutputDownload | null> {
  const [output] = await db.select(outputColumns).from(schema.contentOutputs)
    .innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId)).where(eq(schema.contentOutputs.id, outputId)).limit(1);
  return output ? downloadsFor(output, await renderAssets([outputId])) : null;
}
