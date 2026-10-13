/** Route-handler locals for a signed-in member of a workspace (default: Mokultur, from migration 0016). */
export const MOKULTUR_WORKSPACE = { id: "ws_mokultur", name: "Mokultur", slug: "mokultur" };

export function workspaceLocals(
  user: Record<string, any> | null = { id: "usr_test", username: "test", name: "Test", email: "test@example.invalid", role: "admin" },
  role: "admin" | "creator" = "admin",
  workspace = MOKULTUR_WORKSPACE,
) {
  return {
    user,
    workspace: user ? workspace : null,
    membership: user ? { workspaceId: workspace.id, role, viaAppAdmin: user.role === "admin" } : null,
    workspaces: user ? [{ ...workspace, role }] : [],
  };
}
