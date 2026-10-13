import { describe, expect, test } from "bun:test";
import {
  isAppAdmin,
  requireAppAdmin,
  requireAppAdminPage,
  requireWorkspace,
  requireWorkspaceAdmin,
  requireWorkspaceAdminPage,
  requireWorkspaceOrAppAdmin,
  resolveWorkspace,
  type WorkspaceDirectory,
} from "../apps/web/src/lib/server/workspace";

const mokultur = { id: "ws_mokultur", name: "Mokultur", slug: "mokultur" };
const otaku = { id: "ws_otaku", name: "Seputarotaku", slug: "seputarotaku" };
const appAdmin = { id: "usr_admin", username: "admin", name: "Admin", email: "a@x", role: "admin" };
const editor = { id: "usr_editor", username: "editor", name: "Editor", email: "e@x", role: "editor" };

/** In-memory directory: memberships per user; the App Admin sees every workspace. */
function directory(memberships: Record<string, Array<{ workspace: typeof mokultur; role: "admin" | "creator" }>>): WorkspaceDirectory {
  return {
    async accessible(user) {
      const own = memberships[user.id] || [];
      const all = user.role === "admin" ? [mokultur, otaku] : own.map((membership) => membership.workspace);
      return all.map((workspace) => ({ ...workspace, memberRole: own.find((membership) => membership.workspace.id === workspace.id)?.role ?? null }));
    },
  };
}

async function thrown(run: () => unknown): Promise<any> {
  try { await run(); } catch (error) { return error; }
  return null;
}

describe("resolveWorkspace (hooks.server.ts)", () => {
  const dir = directory({
    usr_editor: [{ workspace: mokultur, role: "creator" }, { workspace: otaku, role: "admin" }],
    usr_admin: [{ workspace: mokultur, role: "admin" }],
  });

  test("the cookie's workspace when the user is a member, with their role there", async () => {
    const resolved = await resolveWorkspace(editor, "ws_otaku", dir);
    expect(resolved.workspace?.id).toBe("ws_otaku");
    expect(resolved.membership).toEqual({ workspaceId: "ws_otaku", role: "admin", viaAppAdmin: false });
    expect(resolved.workspaces.map((workspace) => [workspace.id, workspace.role])).toEqual([["ws_mokultur", "creator"], ["ws_otaku", "admin"]]);
    expect(resolved.cookieRejected).toBe(false);
  });

  test("no cookie: the first workspace", async () => {
    const resolved = await resolveWorkspace(editor, undefined, dir);
    expect(resolved.workspace?.id).toBe("ws_mokultur");
    expect(resolved.membership?.role).toBe("creator");
  });

  test("a cookie naming a workspace the user may not enter falls back and is flagged", async () => {
    const onlyMokultur = directory({ usr_editor: [{ workspace: mokultur, role: "creator" }] });
    const resolved = await resolveWorkspace(editor, "ws_otaku", onlyMokultur);
    expect(resolved.workspace?.id).toBe("ws_mokultur");
    expect(resolved.cookieRejected).toBe(true);
    expect(resolved.workspaces.map((workspace) => workspace.id)).toEqual(["ws_mokultur"]);
  });

  test("the App Admin may enter any workspace and is its admin there, member or not", async () => {
    const resolved = await resolveWorkspace(appAdmin, "ws_otaku", dir);
    expect(resolved.workspace?.id).toBe("ws_otaku");
    expect(resolved.membership).toEqual({ workspaceId: "ws_otaku", role: "admin", viaAppAdmin: true });
    expect(resolved.workspaces.every((workspace) => workspace.role === "admin")).toBe(true);
  });

  test("a user without any workspace gets none (the friendly page)", async () => {
    const resolved = await resolveWorkspace(editor, "ws_mokultur", directory({}));
    expect(resolved.workspace).toBeNull();
    expect(resolved.membership).toBeNull();
    expect(resolved.workspaces).toEqual([]);
  });
});

describe("permission helpers", () => {
  const locals = (user: any, role: "admin" | "creator" | null, workspace: any = mokultur) => ({
    user, workspace: role ? workspace : null, membership: role ? { workspaceId: workspace.id, role, viaAppAdmin: user?.role === "admin" } : null,
  });

  test("requireWorkspace: 401 without a session, 403 without a workspace, the context otherwise", async () => {
    expect((await thrown(() => requireWorkspace(locals(null, null))))?.status).toBe(401);
    const noWorkspace = await thrown(() => requireWorkspace(locals(editor, null)));
    expect(noWorkspace?.status).toBe(403);
    expect(noWorkspace?.body?.error).toBe("NoWorkspace");
    expect(requireWorkspace(locals(editor, "creator")).workspace.id).toBe("ws_mokultur");
    // A membership for another workspace than the active one is not accepted.
    const mismatched = { user: editor, workspace: mokultur, membership: { workspaceId: "ws_otaku", role: "admin", viaAppAdmin: false } };
    expect((await thrown(() => requireWorkspace(mismatched)))?.status).toBe(403);
  });

  test("requireWorkspaceAdmin: workspace admins and the App Admin, not creators", async () => {
    expect(requireWorkspaceAdmin(locals(editor, "admin")).membership.role).toBe("admin");
    expect(requireWorkspaceAdmin(locals(appAdmin, "admin")).user.id).toBe("usr_admin");
    const refused = await thrown(() => requireWorkspaceAdmin(locals(editor, "creator")));
    expect(refused?.status).toBe(403);
    expect(refused?.body).toMatchObject({ error: "Forbidden", message: expect.any(String) });
  });

  test("requireAppAdmin: users.role admin only, regardless of workspace role", async () => {
    expect(requireAppAdmin(locals(appAdmin, null)).id).toBe("usr_admin");
    expect((await thrown(() => requireAppAdmin(locals(editor, "admin"))))?.status).toBe(403);
    expect((await thrown(() => requireAppAdmin(locals(null, null))))?.status).toBe(401);
    expect(isAppAdmin(appAdmin)).toBe(true);
    expect(isAppAdmin(editor)).toBe(false);
  });

  test("requireWorkspaceOrAppAdmin: the App Admin needs no workspace", () => {
    expect(requireWorkspaceOrAppAdmin(locals(appAdmin, null)).workspace).toBeNull();
    expect(requireWorkspaceOrAppAdmin(locals(editor, "creator")).workspace?.id).toBe("ws_mokultur");
  });

  test("page guards redirect lower roles to the dashboard", async () => {
    const creatorPage = await thrown(() => requireWorkspaceAdminPage(locals(editor, "creator")));
    expect([creatorPage?.status, creatorPage?.location]).toEqual([303, "/dashboard"]);
    expect(requireWorkspaceAdminPage(locals(editor, "admin")).workspace.id).toBe("ws_mokultur");
    const wsAdminOnAppPage = await thrown(() => requireAppAdminPage(locals(editor, "admin")));
    expect([wsAdminOnAppPage?.status, wsAdminOnAppPage?.location]).toEqual([303, "/dashboard"]);
    expect(requireAppAdminPage(locals(appAdmin, "admin")).id).toBe("usr_admin");
  });
});
