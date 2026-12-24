import { readWorkspacePrefs, writeWorkspacePrefs } from "@ngomten/database";
import { readStoryDefaults, type StoryDefaults } from "@ngomten/shared/src/story-settings";
import { changeAfterPublish, DEFAULT_AFTER_PUBLISH, readAfterPublish, type AfterPublish } from "@ngomten/shared/src/after-publish";

/**
 * Small per-workspace switches kept in app_settings (`workspace_prefs:<id>`, no migration):
 * - primaryActionAfterRender: the main button once a render is ready, "download" (default: the
 *   team downloads and posts by hand) or "publish" (Publikasikan leads, Download beside it).
 * - firstCaption: a new content's first caption, "auto" (default: the AI's best of three is used,
 *   the other two wait folded in the Caption panel) or "choose" (the three open at the top of the
 *   panel to pick from; the AI's pick is in use meanwhile, so the design has its headline).
 * - learnFromEdits (Belajar dari hasil editan): new drafts take the workspace's finished titles and
 *   captions as examples (content-engine/finished-work.ts); on unless switched off.
 * - storyDefaults: Buat post's Story step as an admin saved it with "Jadikan bawaan" (whether
 *   Story starts switched on, label, line, background, logo); null until saved.
 * - afterPublish (Setelah tayang): rendered files and source videos deleted, and the content moved
 *   to Arsip, once it is live on Instagram or Facebook; both off by default. The worker does it.
 */
export type PrimaryActionAfterRender = "download" | "publish";
export type FirstCaption = "auto" | "choose";
export interface WorkspacePrefs {
  primaryActionAfterRender: PrimaryActionAfterRender;
  firstCaption: FirstCaption;
  learnFromEdits: boolean;
  storyDefaults: StoryDefaults | null;
  afterPublish: AfterPublish;
}
export const DEFAULT_WORKSPACE_PREFS: WorkspacePrefs = { primaryActionAfterRender: "download", firstCaption: "auto", learnFromEdits: true, storyDefaults: null, afterPublish: DEFAULT_AFTER_PUBLISH };

export function normalizeWorkspacePrefs(raw: unknown): WorkspacePrefs {
  const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    primaryActionAfterRender: value.primaryActionAfterRender === "publish" ? "publish" : "download",
    firstCaption: value.firstCaption === "choose" ? "choose" : "auto",
    learnFromEdits: value.learnFromEdits !== false,
    storyDefaults: value.storyDefaults && typeof value.storyDefaults === "object" ? readStoryDefaults(value.storyDefaults) : null,
    afterPublish: readAfterPublish(value.afterPublish),
  };
}

export async function workspacePrefs(workspaceId: string): Promise<WorkspacePrefs> {
  return normalizeWorkspacePrefs(await readWorkspacePrefs(workspaceId).catch(() => null));
}

/** Validates and stores a change; returns the error message for a bad value. */
export async function saveWorkspacePrefs(workspaceId: string, change: Record<string, unknown>): Promise<{ prefs: WorkspacePrefs } | { error: string }> {
  const current = await workspacePrefs(workspaceId);
  if (change.primaryActionAfterRender !== undefined && change.primaryActionAfterRender !== "download" && change.primaryActionAfterRender !== "publish") {
    return { error: "primaryActionAfterRender harus 'download' atau 'publish'." };
  }
  if (change.firstCaption !== undefined && change.firstCaption !== "auto" && change.firstCaption !== "choose") {
    return { error: "firstCaption harus 'auto' atau 'choose'." };
  }
  if (change.learnFromEdits !== undefined && typeof change.learnFromEdits !== "boolean") {
    return { error: "learnFromEdits harus true atau false." };
  }
  if (change.storyDefaults !== undefined && (!change.storyDefaults || typeof change.storyDefaults !== "object" || Array.isArray(change.storyDefaults))) {
    return { error: "storyDefaults harus berupa objek." };
  }
  const afterPublish = change.afterPublish === undefined ? { value: current.afterPublish } : changeAfterPublish(current.afterPublish, change.afterPublish);
  if ("error" in afterPublish) return afterPublish;
  const prefs = normalizeWorkspacePrefs({ ...current, ...change, afterPublish: afterPublish.value });
  await writeWorkspacePrefs(workspaceId, { ...prefs });
  return { prefs };
}
