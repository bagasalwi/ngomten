import type { LayoutServerLoad } from "./$types";
import { workspaceBrand } from "@mokusocial/content-engine";
import { EMPTY_BRAND } from "@mokusocial/template-engine";
import { EDITOR_LAYOUT_COOKIE, parseEditorLayout } from "$lib/editor-layout";
import { waitlistNewCount } from "$lib/server/waitlist";

export const load: LayoutServerLoad = async ({ locals, cookies }) => {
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
    /** The active workspace's brand identity, for previews and editors (empty without a workspace). */
    brand: locals.workspace ? await workspaceBrand(locals.workspace.id) : EMPTY_BRAND,
    /** "tasks": the content editor opens as its own full page (no sidebar); see $lib/editor-layout. */
    editorLayout: parseEditorLayout(cookies.get(EDITOR_LAYOUT_COOKIE)),
    /** App Admins: waitlist sign-ups since they last opened the Waitlist page (sidebar badge). */
    waitlistNew: user?.role === "admin" ? await waitlistNewCount(user.id).catch(() => 0) : 0,
  };
};
