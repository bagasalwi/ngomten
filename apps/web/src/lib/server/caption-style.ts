/**
 * "Ingat gaya ini": a workspace's remembered caption style (caption_style_defaults, 0042) — the
 * tones, length and notes the caption panel starts from. Any member may save it (it only fills the
 * form); admins also see and edit it on /caption-profiles. Reads are fail-soft (null), so a page
 * never breaks on it.
 */
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { isEmptyCaptionStyle, normalizeCaptionStyle, type CaptionStyle, type CaptionGenerationView } from "@mokusocial/caption-engine";
import { latestGenerationView } from "./caption-generations";

export async function loadCaptionStyle(workspaceId: string): Promise<CaptionStyle | null> {
  try {
    const [row] = await db.select({ style: schema.captionStyleDefaults.style }).from(schema.captionStyleDefaults)
      .where(eq(schema.captionStyleDefaults.workspaceId, workspaceId)).limit(1);
    if (!row) return null;
    const style = normalizeCaptionStyle(row.style);
    return isEmptyCaptionStyle(style) ? null : style;
  } catch {
    return null;
  }
}

/** Saves the style (an empty one clears it). Returns what is stored now. */
export async function saveCaptionStyle(workspaceId: string, raw: unknown, userId: string): Promise<CaptionStyle | null> {
  const style = normalizeCaptionStyle(raw);
  if (isEmptyCaptionStyle(style)) {
    await clearCaptionStyle(workspaceId);
    return null;
  }
  const now = new Date();
  await db.insert(schema.captionStyleDefaults)
    .values({ workspaceId, style: style as unknown as Record<string, any>, updatedBy: userId, createdAt: now, updatedAt: now })
    .onDuplicateKeyUpdate({ set: { style: style as unknown as Record<string, any>, updatedBy: userId, updatedAt: now } });
  return style;
}

export async function clearCaptionStyle(workspaceId: string): Promise<void> {
  await db.delete(schema.captionStyleDefaults).where(eq(schema.captionStyleDefaults.workspaceId, workspaceId));
}

/** What the content page's caption panel starts from: the remembered style and the latest run. */
export async function loadCaptionPanelState(workspaceId: string, contentId: string): Promise<{ style: CaptionStyle | null; generation: CaptionGenerationView | null }> {
  const [style, generation] = await Promise.all([loadCaptionStyle(workspaceId), latestGenerationView(contentId)]);
  return { style, generation };
}
