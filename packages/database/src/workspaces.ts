/** The workspace migration 0016 creates for all data that existed before workspaces. */
export const DEFAULT_WORKSPACE_ID = "ws_mokultur";
export const DEFAULT_WORKSPACE = { id: DEFAULT_WORKSPACE_ID, name: "Mokultur", slug: "mokultur" } as const;

/** A member's role inside one workspace. The App Admin (users.role "admin") acts as "admin" everywhere. */
export type WorkspaceRole = "admin" | "creator";
export const WORKSPACE_ROLES: WorkspaceRole[] = ["admin", "creator"];

export function isWorkspaceRole(value: unknown): value is WorkspaceRole {
  return value === "admin" || value === "creator";
}
