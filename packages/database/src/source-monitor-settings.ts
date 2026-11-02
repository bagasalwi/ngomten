import { eq } from "drizzle-orm";
import { db } from "./client";
import { appSettings } from "./schema";

/**
 * The "Sumber otomatis" switch of a workspace (Bagas, 3 Nov 2026: "matikan dulu sumber otomatis").
 * Off: none of its monitors is checked (the poll skips them, "Cek sekarang" refuses) while each
 * monitor keeps its own Jeda/Lanjutkan state; on again, they run at their next due time. Stored
 * in app_settings under one key, so no migration: { pausedWorkspaces: [workspaceId, …] }.
 */
export const SOURCE_MONITORS_SETTING = "source_monitors";

export async function pausedSourceMonitorWorkspaces(): Promise<Set<string>> {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, SOURCE_MONITORS_SETTING)).limit(1);
  const value: any = typeof row?.value === "string" ? JSON.parse(row.value) : row?.value;
  const list = Array.isArray(value?.pausedWorkspaces) ? value.pausedWorkspaces : [];
  return new Set(list.filter((id: unknown): id is string => typeof id === "string" && id.length > 0));
}

export async function isSourceMonitorsPaused(workspaceId: string): Promise<boolean> {
  return (await pausedSourceMonitorWorkspaces()).has(workspaceId);
}

export async function setSourceMonitorsPaused(workspaceId: string, paused: boolean): Promise<boolean> {
  const current = await pausedSourceMonitorWorkspaces();
  if (paused) current.add(workspaceId); else current.delete(workspaceId);
  const value = { pausedWorkspaces: [...current].sort() };
  const [existing] = await db.select({ key: appSettings.key }).from(appSettings).where(eq(appSettings.key, SOURCE_MONITORS_SETTING)).limit(1);
  if (existing) await db.update(appSettings).set({ value, updatedAt: new Date() }).where(eq(appSettings.key, SOURCE_MONITORS_SETTING));
  else await db.insert(appSettings).values({ key: SOURCE_MONITORS_SETTING, value, description: "Sumber otomatis: workspaces whose monitors are switched off", updatedAt: new Date() });
  return paused;
}
