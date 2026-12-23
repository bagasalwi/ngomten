import { eq, like } from "drizzle-orm";
import { db } from "./client";
import { appSettings } from "./schema";

/**
 * Per-workspace caption settings that need no migration, in app_settings:
 * - `content_types:<workspaceId>`: edits to the Tipe konten presets (caption-engine/content-types.ts);
 * - `caption_rules:<workspaceId>`: the banned phrases and the approved examples (style-rules.ts).
 * Read raw here; the engine's normalizers turn them into presets and rules.
 */
const CONTENT_TYPES_KEY = (workspaceId: string) => `content_types:${workspaceId}`;
const CAPTION_RULES_KEY = (workspaceId: string) => `caption_rules:${workspaceId}`;
/** `work_kinds:<workspaceId>`: edits to the Jenis karya presets (caption-engine/work-kinds.ts): guidance and filler hashtags per kind. */
const WORK_KINDS_KEY = (workspaceId: string) => `work_kinds:${workspaceId}`;

async function readSetting(key: string, database = db): Promise<unknown> {
  const [row] = await database.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key)).limit(1);
  if (!row) return null;
  if (typeof row.value === "string") { try { return JSON.parse(row.value); } catch { return null; } }
  return row.value;
}

async function writeSetting(key: string, value: Record<string, any>, description: string, database = db): Promise<void> {
  const [existing] = await database.select({ key: appSettings.key }).from(appSettings).where(eq(appSettings.key, key)).limit(1);
  if (existing) await database.update(appSettings).set({ value, updatedAt: new Date() }).where(eq(appSettings.key, key));
  else await database.insert(appSettings).values({ key, value, description, updatedAt: new Date() });
}

export const readContentTypePresets = (workspaceId: string) => readSetting(CONTENT_TYPES_KEY(workspaceId));
export const writeContentTypePresets = (workspaceId: string, value: Record<string, any>) => writeSetting(CONTENT_TYPES_KEY(workspaceId), value, "Tipe konten presets of a workspace");
export const readCaptionRules = (workspaceId: string) => readSetting(CAPTION_RULES_KEY(workspaceId));
export const readWorkKindPresets = (workspaceId: string) => readSetting(WORK_KINDS_KEY(workspaceId));
export const writeWorkKindPresets = (workspaceId: string, value: Record<string, any>) => writeSetting(WORK_KINDS_KEY(workspaceId), value, "Jenis karya presets of a workspace");
export const writeCaptionRules = (workspaceId: string, value: Record<string, any>) => writeSetting(CAPTION_RULES_KEY(workspaceId), value, "Caption style rules and approved examples of a workspace");

/** `workspace_prefs:<workspaceId>`: small per-workspace switches (primaryActionAfterRender, …). */
const WORKSPACE_PREFS_KEY = (workspaceId: string) => `workspace_prefs:${workspaceId}`;
export const readWorkspacePrefs = (workspaceId: string) => readSetting(WORKSPACE_PREFS_KEY(workspaceId));
/** Every workspace's preferences, for work the worker does by itself (Setelah tayang). */
export async function allWorkspacePrefs(): Promise<Array<{ workspaceId: string; prefs: unknown }>> {
  const prefix = WORKSPACE_PREFS_KEY("");
  const rows = await db.select({ key: appSettings.key, value: appSettings.value }).from(appSettings).where(like(appSettings.key, `${prefix.replaceAll("_", "\\_")}%`));
  return rows.filter((row) => row.key.startsWith(prefix)).map((row) => ({ workspaceId: row.key.slice(prefix.length), prefs: row.value }));
}
export const writeWorkspacePrefs = (workspaceId: string, value: Record<string, any>) => writeSetting(WORKSPACE_PREFS_KEY(workspaceId), value, "Per-workspace preferences (editor actions)");

/** `text_styles:<workspaceId>`: the workspace's saved title styles (Reels editor, Gaya tersimpan). */
const TEXT_STYLES_KEY = (workspaceId: string) => `text_styles:${workspaceId}`;
export const readTextStyles = (workspaceId: string) => readSetting(TEXT_STYLES_KEY(workspaceId));
export const writeTextStyles = (workspaceId: string, value: Record<string, any>) => writeSetting(TEXT_STYLES_KEY(workspaceId), value, "Saved title styles of a workspace (Reels editor)");

/** `template_logo_size:<workspaceId>`: { size } of the logo in all the workspace's templates (Template → Ukuran logo). */
const LOGO_SIZE_KEY = (workspaceId: string) => `template_logo_size:${workspaceId}`;
export const readTemplateLogoSize = (workspaceId: string, database = db) => readSetting(LOGO_SIZE_KEY(workspaceId), database);
export const writeTemplateLogoSize = (workspaceId: string, size: number, database = db) => writeSetting(LOGO_SIZE_KEY(workspaceId), { size }, "Logo size of a workspace's templates (share of each design's own)", database);
