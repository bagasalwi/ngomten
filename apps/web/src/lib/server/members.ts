/**
 * Workspace members, managed by the workspace's admins (and the App Admin inside the workspace):
 * list, add by email (an existing account joins; a new address gets an account with a one-time
 * password), change the role, remove, and reset the password of an account that belongs to this
 * workspace only. The App Admin's own pages (/users, /workspaces) keep the global view.
 */
import { db, schema, isWorkspaceRole, type WorkspaceRole } from "@mokusocial/database";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { normalizeEmail } from "./users";

export interface MemberRow {
  userId: string;
  name: string;
  username: string | null;
  email: string;
  role: WorkspaceRole;
  /** The account is an App Admin (managed on /users only). */
  appAdmin: boolean;
  /** Other workspaces the account belongs to (a shared account's password is not ours to reset). */
  otherWorkspaces: number;
  joinedAt: Date;
}

import type { MemberTarget } from "$lib/member-rules";
export { memberActionError, type MemberAction, type MemberActor, type MemberTarget } from "$lib/member-rules";

/** A readable one-time password: 16 characters, no look-alikes (0/O, 1/l/I). */
export function temporaryPassword(length = 16): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

/** "nama.depan+x@media.id" → "nama-depan-x" (3–64 of [A-Za-z0-9_-]). */
export function usernameFromEmail(email: string): string {
  const local = email.split("@")[0] || "user";
  const base = local.normalize("NFKD").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 56);
  return base.length >= 3 ? base : `${base || "user"}-${Math.random().toString(36).slice(2, 5)}`;
}

export async function listMembers(workspaceId: string): Promise<MemberRow[]> {
  const rows = await db.select({
    userId: schema.users.id, name: schema.users.name, username: schema.users.username, email: schema.users.email,
    appRole: schema.users.role, role: schema.workspaceMembers.role, joinedAt: schema.workspaceMembers.createdAt,
  }).from(schema.workspaceMembers)
    .innerJoin(schema.users, eq(schema.users.id, schema.workspaceMembers.userId))
    .where(eq(schema.workspaceMembers.workspaceId, workspaceId))
    .orderBy(asc(schema.users.name));
  const others = rows.length ? await db.select({ userId: schema.workspaceMembers.userId, total: count() }).from(schema.workspaceMembers)
    .where(inArray(schema.workspaceMembers.userId, rows.map((row) => row.userId)))
    .groupBy(schema.workspaceMembers.userId) : [];
  return rows.map((row) => ({
    userId: row.userId, name: row.name, username: row.username, email: row.email,
    role: isWorkspaceRole(row.role) ? row.role : "creator",
    appAdmin: row.appRole === "admin",
    otherWorkspaces: Math.max(0, Number(others.find((other) => other.userId === row.userId)?.total ?? 1) - 1),
    joinedAt: row.joinedAt,
  }));
}

export async function memberTarget(workspaceId: string, userId: string): Promise<(MemberTarget & { name: string; role: WorkspaceRole }) | null> {
  const member = (await listMembers(workspaceId)).find((row) => row.userId === userId);
  return member ? { userId, appAdmin: member.appAdmin, otherWorkspaces: member.otherWorkspaces, name: member.name, role: member.role } : null;
}

export async function audit(eventType: string, workspaceId: string, actorId: string, details: Record<string, unknown>) {
  await db.insert(schema.auditLogs).values({
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    eventType, entityType: "workspace", entityId: workspaceId, actorId, details,
  }).catch((error) => console.error("Audit log failed", error));
}

/**
 * Adds `email` to the workspace. An existing account joins as it is (its name and password stay
 * its own); a new address becomes an account with a one-time password, returned once.
 */
export async function addMemberByEmail(workspaceId: string, input: { email: string; name: string; role: WorkspaceRole }):
  Promise<{ status: 201; userId: string; name: string; created: boolean; temporaryPassword?: string } | { status: 400 | 409; error: string }> {
  const email = normalizeEmail(input.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) return { status: 400, error: "Masukkan alamat email yang valid." };
  const [existing] = await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(eq(schema.users.email, email)).limit(1);
  const now = new Date();
  if (existing) {
    const [member] = await db.select({ userId: schema.workspaceMembers.userId }).from(schema.workspaceMembers)
      .where(and(eq(schema.workspaceMembers.workspaceId, workspaceId), eq(schema.workspaceMembers.userId, existing.id))).limit(1);
    if (member) return { status: 409, error: `${existing.name} sudah menjadi anggota workspace ini.` };
    await db.insert(schema.workspaceMembers).values({ workspaceId, userId: existing.id, role: input.role, createdAt: now, updatedAt: now });
    return { status: 201, userId: existing.id, name: existing.name, created: false };
  }
  const name = input.name.trim().slice(0, 255) || email.split("@")[0];
  let username = usernameFromEmail(email);
  for (let n = 2; (await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.username, username)).limit(1)).length; n++) {
    username = `${usernameFromEmail(email).slice(0, 58)}-${n}`;
  }
  const password = temporaryPassword();
  const id = `usr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await Bun.password.hash(password, { algorithm: "argon2id" });
  await db.transaction(async (tx) => {
    await tx.insert(schema.users).values({ id, name, username, email, passwordHash, role: "editor", createdAt: now });
    await tx.insert(schema.workspaceMembers).values({ workspaceId, userId: id, role: input.role, createdAt: now, updatedAt: now });
  });
  return { status: 201, userId: id, name, created: true, temporaryPassword: password };
}

/** A new one-time password for the account; every session of it ends. */
export async function resetPassword(userId: string): Promise<string> {
  const password = temporaryPassword();
  const passwordHash = await Bun.password.hash(password, { algorithm: "argon2id" });
  await db.update(schema.users).set({ passwordHash, sessionVersion: sql.raw("session_version + 1"), updatedAt: new Date() }).where(eq(schema.users.id, userId));
  return password;
}
