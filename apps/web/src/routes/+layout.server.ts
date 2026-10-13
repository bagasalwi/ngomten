import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async ({ locals }) => {
  const user = locals.user;
  return {
    user: user
      ? {
          id: user.id,
          username: user.username,
          name: user.name,
          email: user.email,
          role: user.role,
        }
      : null,
    /** Active workspace and the user's effective role in it ("admin" | "creator"). */
    workspace: locals.workspace,
    workspaceRole: locals.membership?.role ?? null,
    workspaces: locals.workspaces ?? [],
    isAppAdmin: user?.role === "admin",
  };
};
