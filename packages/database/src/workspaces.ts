import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "./client";
import { captionProfiles, workspaces } from "./schema";

/** A member's role inside one workspace. The App Admin (users.role "admin") acts as "admin" everywhere. */
export type WorkspaceRole = "admin" | "creator";
export const WORKSPACE_ROLES: WorkspaceRole[] = ["admin", "creator"];

export function isWorkspaceRole(value: unknown): value is WorkspaceRole {
  return value === "admin" || value === "creator";
}

/**
 * The stored brand of a workspace plus its name; null when the workspace does not exist.
 * Callers turn it into a WorkspaceBrand with normalizeBrand(row.brand, row.name).
 */
export async function getWorkspaceBrandRow(workspaceId: string | null | undefined, database = db): Promise<{ name: string; slug: string; brand: Record<string, any> | null } | null> {
  if (!workspaceId) return null;
  const [row] = await database.select({ name: workspaces.name, slug: workspaces.slug, brand: workspaces.brand }).from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1);
  return row ? { name: row.name, slug: row.slug, brand: (row.brand as Record<string, any> | null) ?? null } : null;
}

export type CaptionProfileRow = typeof captionProfiles.$inferSelect;

/** The caption profile generation uses in a workspace: its oldest active profile; null when it has none. */
export async function getActiveCaptionProfile(workspaceId: string | null | undefined, database = db): Promise<CaptionProfileRow | null> {
  if (!workspaceId) return null;
  const [row] = await database.select().from(captionProfiles)
    .where(and(eq(captionProfiles.workspaceId, workspaceId), eq(captionProfiles.isActive, true)))
    .orderBy(asc(captionProfiles.createdAt), desc(captionProfiles.version), asc(captionProfiles.id)).limit(1);
  return row ?? null;
}
