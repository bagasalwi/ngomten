import { describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { addMemberByEmail, listMembers, respondToInvite } from "../apps/web/src/lib/server/members";

/** Adding people by email: an existing account is invited (it decides), a new one is created here. */
let rows: Record<string, any[]> = {};
const fake = useFakeDb((table) => {
  if (table === fake.schema.users) return rows.users || [];
  if (table === fake.schema.workspaceMembers) return rows.members || [];
  if (table === fake.schema.workspaceInvites) return rows.invites || [];
  return [];
});
const wsAdmin = { userId: "usr_admin", appAdmin: false };
const writesTo = (table: unknown, kind: string) => fake.writes.filter((write) => write.table === table && write.kind === kind);

describe("adding a member by email", () => {
  test("an existing account gets an invite, not a membership", async () => {
    rows = { users: [{ id: "usr_other", name: "Orang Lain" }], members: [], invites: [] };
    fake.writes.length = 0;
    const result = await addMemberByEmail("ws_1", { email: "orang@media.id", name: "", role: "admin" }, wsAdmin);
    expect(result).toMatchObject({ status: 201, userId: "usr_other", created: false, invited: true });
    expect(writesTo(fake.schema.workspaceMembers, "insert")).toHaveLength(0);
    expect(writesTo(fake.schema.workspaceInvites, "insert")[0].data).toMatchObject({ workspaceId: "ws_1", userId: "usr_other", role: "admin", invitedBy: "usr_admin" });
  });

  test("a second invite to the same account is refused", async () => {
    rows = { users: [{ id: "usr_other", name: "Orang Lain" }], members: [], invites: [{ userId: "usr_other" }] };
    const result = await addMemberByEmail("ws_1", { email: "orang@media.id", name: "", role: "creator" }, wsAdmin);
    expect(result).toMatchObject({ status: 409 });
  });

  test("the App Admin still adds an existing account directly", async () => {
    rows = { users: [{ id: "usr_other", name: "Orang Lain" }], members: [], invites: [] };
    fake.writes.length = 0;
    const result = await addMemberByEmail("ws_1", { email: "orang@media.id", name: "", role: "creator" }, { userId: "usr_root", appAdmin: true });
    expect(result).toMatchObject({ status: 201, invited: false });
    expect(writesTo(fake.schema.workspaceMembers, "insert")).toHaveLength(1);
  });

  test("a new address becomes an account of this workspace with a one-time password", async () => {
    rows = { users: [], members: [], invites: [] };
    fake.writes.length = 0;
    const result = await addMemberByEmail("ws_1", { email: "baru@media.id", name: "Baru", role: "creator" }, wsAdmin);
    expect(result).toMatchObject({ status: 201, created: true, invited: false });
    expect((result as any).temporaryPassword).toHaveLength(16);
    expect(writesTo(fake.schema.users, "insert")[0].data).toMatchObject({ email: "baru@media.id", createdInWorkspaceId: "ws_1" });
    expect(writesTo(fake.schema.workspaceMembers, "insert")).toHaveLength(1);
  });

  test("members know whether their account was created here", async () => {
    rows = { members: [
      { userId: "usr_a", name: "A", username: "a", email: "a@x", appRole: "editor", createdIn: "ws_1", role: "creator", joinedAt: new Date() },
      { userId: "usr_b", name: "B", username: "b", email: "b@x", appRole: "editor", createdIn: null, role: "creator", joinedAt: new Date() },
    ] };
    const members = await listMembers("ws_1");
    expect(members.map((member) => [member.userId, member.createdHere])).toEqual([["usr_a", true], ["usr_b", false]]);
  });
});

describe("answering an invite", () => {
  test("accepting turns the invite into a membership with the invited role", async () => {
    rows = { invites: [{ role: "admin", workspaceName: "Mokultur" }] };
    fake.writes.length = 0;
    expect(await respondToInvite("usr_other", "ws_1", true)).toEqual({ status: 200, joined: true, workspaceName: "Mokultur" });
    expect(writesTo(fake.schema.workspaceInvites, "delete")).toHaveLength(1);
    expect(writesTo(fake.schema.workspaceMembers, "insert")[0].data).toMatchObject({ workspaceId: "ws_1", userId: "usr_other", role: "admin" });
  });

  test("declining only drops the invite", async () => {
    rows = { invites: [{ role: "creator", workspaceName: "Mokultur" }] };
    fake.writes.length = 0;
    expect(await respondToInvite("usr_other", "ws_1", false)).toMatchObject({ status: 200, joined: false });
    expect(writesTo(fake.schema.workspaceMembers, "insert")).toHaveLength(0);
    expect(writesTo(fake.schema.workspaceInvites, "delete")).toHaveLength(1);
  });

  test("an invite that is gone cannot be accepted", async () => {
    rows = { invites: [] };
    expect(await respondToInvite("usr_other", "ws_1", true)).toMatchObject({ status: 404 });
  });

  test("the invite routes answer for the signed-in account only and stay open without a workspace", async () => {
    rows = { invites: [{ role: "creator", workspaceName: "Mokultur" }] };
    fake.writes.length = 0;
    const { POST } = await import("../apps/web/src/routes/api/invites/[workspaceId]/+server");
    const request = (body: unknown) => new Request("http://localhost/api/invites/ws_1", { method: "POST", headers: { origin: "http://localhost", "content-type": "application/json" }, body: JSON.stringify(body) });
    const anonymous = await POST({ locals: { user: null }, params: { workspaceId: "ws_1" }, request: request({ accept: true }), url: new URL("http://localhost/api/invites/ws_1") } as any);
    expect(anonymous.status).toBe(401);
    const bad = await POST({ locals: { user: { id: "usr_other" } }, params: { workspaceId: "ws_1" }, request: request({ accept: "ya" }), url: new URL("http://localhost/api/invites/ws_1") } as any);
    expect(bad.status).toBe(400);
    const ok = await POST({ locals: { user: { id: "usr_other" } }, params: { workspaceId: "ws_1" }, request: request({ accept: true }), url: new URL("http://localhost/api/invites/ws_1") } as any);
    expect(ok.status).toBe(200);
    expect(writesTo(fake.schema.workspaceMembers, "insert")[0].data).toMatchObject({ userId: "usr_other" });
  });
});
