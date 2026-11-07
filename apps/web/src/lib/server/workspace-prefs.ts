import { readWorkspacePrefs, writeWorkspacePrefs } from "@mokusocial/database";

/**
 * Small per-workspace switches kept in app_settings (`workspace_prefs:<id>`, no migration):
 * - primaryActionAfterRender: the main button once a render is ready, "download" (default: the
 *   team downloads and posts by hand) or "publish" (Publikasikan leads, Download beside it).
 */
export type PrimaryActionAfterRender = "download" | "publish";
export interface WorkspacePrefs {
  primaryActionAfterRender: PrimaryActionAfterRender;
}
export const DEFAULT_WORKSPACE_PREFS: WorkspacePrefs = { primaryActionAfterRender: "download" };

export function normalizeWorkspacePrefs(raw: unknown): WorkspacePrefs {
  const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return { primaryActionAfterRender: value.primaryActionAfterRender === "publish" ? "publish" : "download" };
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
  const prefs = normalizeWorkspacePrefs({ ...current, ...change });
  await writeWorkspacePrefs(workspaceId, { ...prefs });
  return { prefs };
}
