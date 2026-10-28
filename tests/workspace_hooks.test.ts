import { describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { createSessionToken } from "../apps/web/src/lib/server/auth";

// Sessions are signed with SESSION_SECRET only (no built-in fallback).
process.env.SESSION_SECRET ||= "test-session-secret-hooks";

/** hooks.server.ts with a fake database: who gets which workspace, and what a user without one sees. */
let users: any[] = [];
let memberships: any[] = [];
let workspaces: any[] = [];
const fake = useFakeDb((table) => table === fake.schema.users ? users : table === fake.schema.workspaceMembers ? memberships : table === fake.schema.workspaces ? workspaces : []);

const mokultur = { id: "ws_mokultur", name: "Mokultur", slug: "mokultur", createdAt: new Date("2026-01-01") };
const editor = { id: "usr_editor", username: "editor", name: "Editor", email: "e@x", role: "editor", sessionVersion: 1 };

async function request(pathname: string, cookies: Record<string, string> = {}) {
  const { handle } = await import("../apps/web/src/hooks.server");
  const jar = new Map(Object.entries(cookies));
  const set: Record<string, string> = {};
  const event: any = {
    url: new URL(pathname, "http://localhost"),
    cookies: {
      get: (name: string) => jar.get(name),
      set: (name: string, value: string) => { set[name] = value; jar.set(name, value); },
      delete: (name: string) => { set[name] = ""; jar.delete(name); },
    },
    locals: {},
  };
  let resolved = false;
  try {
    const response = await handle({ event, resolve: async () => { resolved = true; return new Response("ok"); } });
    return { status: response.status, body: await response.clone().json().catch(() => null), resolved, locals: event.locals, set };
  } catch (error: any) {
    return { status: error.status, location: error.location, resolved, locals: event.locals, set };
  }
}

describe("workspace resolution in hooks", () => {
  const session = () => ({ mokusocial_session: createSessionToken(editor) });

  test("a member lands in their workspace; the cookie is set", async () => {
    users = [editor];
    workspaces = [mokultur];
    memberships = [{ workspaceId: "ws_mokultur", role: "creator" }];
    const result = await request("/dashboard", session());
    expect(result.resolved).toBe(true);
    expect(result.locals.workspace.id).toBe("ws_mokultur");
    expect(result.locals.membership).toEqual({ workspaceId: "ws_mokultur", role: "creator", viaAppAdmin: false });
    expect(result.set.mokusocial_workspace).toBe("ws_mokultur");
  });

  test("a user without a workspace is sent to the friendly page; APIs answer 403 NoWorkspace", async () => {
    users = [editor];
    workspaces = [];
    memberships = [];
    const page = await request("/dashboard", session());
    expect([page.status, page.location]).toEqual([303, "/tanpa-workspace"]);
    const friendly = await request("/tanpa-workspace", session());
    expect(friendly.resolved).toBe(true);
    const api = await request("/api/content", session());
    expect(api.status).toBe(403);
    expect(api.body.error).toBe("NoWorkspace");
  });

  test("public storage stays public and needs no workspace", async () => {
    users = [];
    const result = await request("/api/storage/content/x/source/a.png");
    expect(result.resolved).toBe(true);
    expect(result.locals.workspace).toBeNull();
  });
});
