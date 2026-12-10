/**
 * Workspace members, managed by the workspace's admins (and the App Admin inside the workspace):
 * list, add by email (an existing account gets an invite it accepts or declines; a new address
 * gets an account with a one-time password), change the role, remove, and reset the password of
 * an account this workspace created that belongs to no other workspace. The App Admin's own pages
 * (/users, /workspaces) keep the global view.
 */
import { db, schema, isWorkspaceRole, type WorkspaceRole } from "@ngomten/database";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { normalizeEmail } from "./users";
import { appUrl, composeMail, mailEnabled, sendMail } from "./mail";
import { authTokenPath, createAuthToken } from "./auth-tokens";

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
  /** The account was created from this workspace (only then may its admins reset the password). */
  createdHere: boolean;
  joinedAt: Date;
}

/** An existing account invited to the workspace, waiting for its owner to accept ("Menunggu diterima"). */
export interface InviteRow {
  userId: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  invitedAt: Date;
}

/** An invite as the invited account sees it (dashboard, the no-workspace page). */
export interface MyInvite {
  workspaceId: string;
  workspaceName: string;
  role: WorkspaceRole;
  invitedBy: string | null;
  invitedAt: Date;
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
    appRole: schema.users.role, createdIn: schema.users.createdInWorkspaceId, role: schema.workspaceMembers.role, joinedAt: schema.workspaceMembers.createdAt,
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
    createdHere: Boolean(row.createdIn) && row.createdIn === workspaceId,
    joinedAt: row.joinedAt,
  }));
}

export async function memberTarget(workspaceId: string, userId: string): Promise<(MemberTarget & { name: string; role: WorkspaceRole }) | null> {
  const member = (await listMembers(workspaceId)).find((row) => row.userId === userId);
  return member ? { userId, appAdmin: member.appAdmin, otherWorkspaces: member.otherWorkspaces, createdHere: member.createdHere, name: member.name, role: member.role } : null;
}

export async function audit(eventType: string, workspaceId: string, actorId: string, details: Record<string, unknown>) {
  await db.insert(schema.auditLogs).values({
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    eventType, entityType: "workspace", entityId: workspaceId, actorId, details,
    // DB default is the server time (WIB); timestamps are UTC (drizzle).
    createdAt: new Date(),
  }).catch((error) => console.error("Audit log failed", error));
}

/** The workspace's open invites, newest first. */
export async function listInvites(workspaceId: string): Promise<InviteRow[]> {
  const rows = await db.select({
    userId: schema.users.id, name: schema.users.name, email: schema.users.email,
    role: schema.workspaceInvites.role, invitedAt: schema.workspaceInvites.createdAt,
  }).from(schema.workspaceInvites)
    .innerJoin(schema.users, eq(schema.users.id, schema.workspaceInvites.userId))
    .where(eq(schema.workspaceInvites.workspaceId, workspaceId))
    .orderBy(desc(schema.workspaceInvites.createdAt));
  return rows.map((row) => ({ ...row, role: isWorkspaceRole(row.role) ? row.role : "creator" }));
}

/** Withdraws an invite; false when there was none. */
export async function cancelInvite(workspaceId: string, userId: string): Promise<boolean> {
  const where = and(eq(schema.workspaceInvites.workspaceId, workspaceId), eq(schema.workspaceInvites.userId, userId));
  const [invite] = await db.select({ userId: schema.workspaceInvites.userId }).from(schema.workspaceInvites).where(where).limit(1);
  if (!invite) return false;
  await db.delete(schema.workspaceInvites).where(where);
  return true;
}

/** The invites waiting for this account, with the workspace's name and who sent them. */
export async function invitesForUser(userId: string): Promise<MyInvite[]> {
  const rows = await db.select({
    workspaceId: schema.workspaceInvites.workspaceId, workspaceName: schema.workspaces.name, role: schema.workspaceInvites.role,
    invitedById: schema.workspaceInvites.invitedBy, invitedAt: schema.workspaceInvites.createdAt,
  }).from(schema.workspaceInvites)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.workspaceInvites.workspaceId))
    .where(eq(schema.workspaceInvites.userId, userId))
    .orderBy(desc(schema.workspaceInvites.createdAt));
  const inviterIds = [...new Set(rows.map((row) => row.invitedById).filter((id): id is string => Boolean(id)))];
  const inviters = inviterIds.length ? await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, inviterIds)) : [];
  return rows.map((row) => ({
    workspaceId: row.workspaceId,
    workspaceName: row.workspaceName,
    role: isWorkspaceRole(row.role) ? row.role : "creator",
    invitedBy: inviters.find((inviter) => inviter.id === row.invitedById)?.name ?? null,
    invitedAt: row.invitedAt,
  }));
}

/**
 * The invited account answers its own invite: accepting makes it a member with the invited role,
 * declining drops the invite. Only the invite of `userId` is ever touched.
 */
export async function respondToInvite(userId: string, workspaceId: string, accept: boolean):
  Promise<{ status: 200; joined: boolean; workspaceName: string } | { status: 404; error: string }> {
  const where = and(eq(schema.workspaceInvites.workspaceId, workspaceId), eq(schema.workspaceInvites.userId, userId));
  const [invite] = await db.select({ role: schema.workspaceInvites.role, workspaceName: schema.workspaces.name }).from(schema.workspaceInvites)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.workspaceInvites.workspaceId))
    .where(where).limit(1);
  if (!invite) return { status: 404, error: "Undangan ini sudah tidak berlaku." };
  const role: WorkspaceRole = isWorkspaceRole(invite.role) ? invite.role : "creator";
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.delete(schema.workspaceInvites).where(where);
    if (accept) {
      await tx.insert(schema.workspaceMembers).values({ workspaceId, userId, role, createdAt: now, updatedAt: now })
        .onDuplicateKeyUpdate({ set: { updatedAt: now } });
    }
  });
  return { status: 200, joined: accept, workspaceName: invite.workspaceName };
}

/** Who invites, into which workspace (the invite emails name both). */
async function inviteContext(workspaceId: string, actorId: string) {
  const [workspace] = await db.select({ name: schema.workspaces.name }).from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId)).limit(1);
  const [actor] = await db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, actorId)).limit(1);
  return { workspaceName: workspace?.name || "Ngomten", actorName: actor?.name || "Admin" };
}

/**
 * Adds `email` to the workspace. An existing account is invited: it joins only once its owner
 * accepts (its name and password stay its own); with email on, the owner gets a note. The App
 * Admin, who manages every account anyway, adds it straight away. A new address becomes an
 * account of this workspace: with email on, it gets a "Buat password" link (7 days); without
 * email (or when sending fails) a one-time password, returned once, that must be changed at the
 * first sign-in.
 */
export async function addMemberByEmail(workspaceId: string, input: { email: string; name: string; role: WorkspaceRole }, actor: { userId: string; appAdmin: boolean }, options: { origin?: string } = {}):
  Promise<{ status: 201; userId: string; name: string; created: boolean; invited: boolean; temporaryPassword?: string; emailed?: boolean; emailError?: string } | { status: 400 | 409; error: string }> {
  const email = normalizeEmail(input.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) return { status: 400, error: "Masukkan alamat email yang valid." };
  const [existing] = await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(eq(schema.users.email, email)).limit(1);
  const now = new Date();
  if (existing) {
    const [member] = await db.select({ userId: schema.workspaceMembers.userId }).from(schema.workspaceMembers)
      .where(and(eq(schema.workspaceMembers.workspaceId, workspaceId), eq(schema.workspaceMembers.userId, existing.id))).limit(1);
    if (member) return { status: 409, error: `${existing.name} sudah menjadi anggota workspace ini.` };
    if (actor.appAdmin) {
      await db.insert(schema.workspaceMembers).values({ workspaceId, userId: existing.id, role: input.role, createdAt: now, updatedAt: now });
      await cancelInvite(workspaceId, existing.id);
      return { status: 201, userId: existing.id, name: existing.name, created: false, invited: false };
    }
    const [invite] = await db.select({ userId: schema.workspaceInvites.userId }).from(schema.workspaceInvites)
      .where(and(eq(schema.workspaceInvites.workspaceId, workspaceId), eq(schema.workspaceInvites.userId, existing.id))).limit(1);
    if (invite) return { status: 409, error: `${existing.name} sudah diundang dan belum menerima undangannya.` };
    await db.insert(schema.workspaceInvites).values({ workspaceId, userId: existing.id, role: input.role, invitedBy: actor.userId, createdAt: now });
    let emailed = false;
    if (mailEnabled()) {
      const context = await inviteContext(workspaceId, actor.userId);
      emailed = (await sendMail(composeMail({
        to: email,
        subject: `Ngomten: undangan ke ${context.workspaceName}`,
        title: `${context.actorName} mengundang Anda ke ${context.workspaceName}`,
        paragraphs: [`Halo ${existing.name}, masuk ke Ngomten lalu terima undangannya di dashboard. Anda bergabung sebagai ${input.role === "admin" ? "Admin" : "Creator"}.`],
        button: { label: "Buka Ngomten", url: appUrl("/dashboard", options.origin) },
      }))).ok;
    }
    return { status: 201, userId: existing.id, name: existing.name, created: false, invited: true, emailed };
  }
  const name = input.name.trim().slice(0, 255) || email.split("@")[0];
  let username = usernameFromEmail(email);
  for (let n = 2; (await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.username, username)).limit(1)).length; n++) {
    username = `${usernameFromEmail(email).slice(0, 58)}-${n}`;
  }
  const byEmail = mailEnabled();
  // With email the password is never seen by anyone: the member makes their own from the link.
  const password = byEmail ? `${temporaryPassword(32)}!` : temporaryPassword();
  const id = `usr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await Bun.password.hash(password, { algorithm: "argon2id" });
  await db.transaction(async (tx) => {
    // createdInWorkspaceId: this workspace's admins may later reset the password (member-rules).
    await tx.insert(schema.users).values({ id, name, username, email, passwordHash, role: "editor", createdInWorkspaceId: workspaceId, mustChangePassword: !byEmail, createdAt: now });
    await tx.insert(schema.workspaceMembers).values({ workspaceId, userId: id, role: input.role, createdAt: now, updatedAt: now });
  });
  if (!byEmail) return { status: 201, userId: id, name, created: true, invited: false, temporaryPassword: password };
  const token = await createAuthToken(id, "invite", actor.userId, now);
  const context = await inviteContext(workspaceId, actor.userId);
  const sent = await sendMail(composeMail({
    to: email,
    subject: `Ngomten: ${context.actorName} mengundang Anda ke ${context.workspaceName}`,
    title: `Bergabung dengan ${context.workspaceName}`,
    paragraphs: [
      `Halo ${name}, ${context.actorName} menambahkan Anda ke workspace ${context.workspaceName} di Ngomten sebagai ${input.role === "admin" ? "Admin" : "Creator"}.`,
      `Buat password Anda lewat link di bawah (berlaku 7 hari). Username Anda: ${username}.`,
    ],
    button: { label: "Buat password", url: appUrl(authTokenPath(token), options.origin) },
  }));
  if (sent.ok) return { status: 201, userId: id, name, created: true, invited: false, emailed: true };
  // Sending failed: fall back to a one-time password the admin passes on.
  const fallback = await resetPassword(id);
  return { status: 201, userId: id, name, created: true, invited: false, emailed: false, emailError: sent.error, temporaryPassword: fallback };
}

/** A new one-time password for the account; every session of it ends; the owner must change it at the next sign-in. */
export async function resetPassword(userId: string): Promise<string> {
  const password = temporaryPassword();
  const passwordHash = await Bun.password.hash(password, { algorithm: "argon2id" });
  await db.update(schema.users).set({ passwordHash, mustChangePassword: true, sessionVersion: sql.raw("session_version + 1"), updatedAt: new Date() }).where(eq(schema.users.id, userId));
  return password;
}
