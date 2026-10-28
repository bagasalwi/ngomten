import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { memberActionError } from "../apps/web/src/lib/member-rules";
import { temporaryPassword, usernameFromEmail } from "../apps/web/src/lib/server/members";
import * as directory from "../apps/web/src/lib/server/user-directory";

describe("who may manage which member", () => {
  const wsAdmin = { userId: "u_admin", appAdmin: false };
  const appAdmin = { userId: "u_root", appAdmin: true };
  const creator = { userId: "u_creator", appAdmin: false, otherWorkspaces: 0, createdHere: true };
  const shared = { userId: "u_shared", appAdmin: false, otherWorkspaces: 2, createdHere: true };
  const root = { userId: "u_root2", appAdmin: true, otherWorkspaces: 0, createdHere: false };
  test("a workspace admin manages creators and admins of this workspace", () => {
    for (const action of ["role", "remove", "password"] as const) expect(memberActionError(wsAdmin, creator, action)).toBeNull();
  });
  test("a password is reset only for an account this workspace created and shares with no one", () => {
    // An account that existed before (it joined by invite) belongs to its owner, even if it is in no other workspace.
    const joined = { ...creator, userId: "u_joined", createdHere: false };
    expect(memberActionError(wsAdmin, joined, "password")).toContain("tidak dibuat dari workspace ini");
    expect(memberActionError(wsAdmin, joined, "role")).toBeNull();
    expect(memberActionError(wsAdmin, { ...creator, otherWorkspaces: 1 }, "password")).toContain("workspace lain");
    expect(memberActionError(appAdmin, joined, "password")).toBeNull();
  });
  test("never themselves (no lock-out)", () => {
    for (const action of ["role", "remove", "password"] as const) expect(memberActionError(wsAdmin, { ...creator, userId: "u_admin" }, action)).not.toBeNull();
  });
  test("a shared account's password and any App Admin stay with the App Admin", () => {
    expect(memberActionError(wsAdmin, shared, "password")).toContain("workspace lain");
    expect(memberActionError(wsAdmin, shared, "role")).toBeNull();
    expect(memberActionError(wsAdmin, root, "role")).toContain("App Admin");
    expect(memberActionError(appAdmin, shared, "password")).toBeNull();
    expect(memberActionError(appAdmin, root, "password")).toContain("App Admin");
    expect(memberActionError(appAdmin, root, "role")).toBeNull();
  });
});

test("one-time passwords are long, varied and unambiguous", () => {
  const values = new Set(Array.from({ length: 50 }, () => temporaryPassword()));
  expect(values.size).toBe(50);
  for (const value of values) { expect(value).toHaveLength(16); expect(value).not.toMatch(/[0O1lI]/); }
});

test("usernames from email addresses", () => {
  expect(usernameFromEmail("nama.depan+x@media.id")).toBe("nama-depan-x");
  expect(usernameFromEmail("ab@x.id")).toMatch(/^ab-[a-z0-9]{3}$/);
});

test("user tiers: App Admin, workspace admin, creator, none", () => {
  const sqlite = new Database(":memory:");
  sqlite.exec(`CREATE TABLE users (id TEXT, name TEXT, username TEXT, email TEXT, role TEXT, created_at TEXT);
    CREATE TABLE workspace_members (workspace_id TEXT, user_id TEXT, role TEXT);
    INSERT INTO users VALUES ('root','Root','root','r@x','admin','1'),('wa','Wa','wa','wa@x','editor','2'),('cr','Cr','cr','cr@x','editor','3'),('no','No','no','no@x','editor','4'),('mix','Mix','mix','m@x','editor','5');
    INSERT INTO workspace_members VALUES ('w1','wa','admin'),('w1','cr','creator'),('w1','mix','creator'),('w2','mix','admin'),('w1','root','creator');`);
  const ids = (tier: any) => {
    const { sql, params } = directory.tierQuery(tier).toSQL();
    return (sqlite.query(sql).all(...(params as any[])) as any[]).map((row) => row.id).sort();
  };
  expect(ids("app-admin")).toEqual(["root"]);
  expect(ids("workspace-admin")).toEqual(["mix", "wa"]);
  expect(ids("creator")).toEqual(["cr"]);
  expect(ids("none")).toEqual(["no"]);
  expect(directory.parseTier("x")).toBe("all");
  sqlite.close();
});
