import { and, eq, ne, sql } from "drizzle-orm";
import { db, schema } from "@ngomten/database";
import { passwordMatches, type AuthUser } from "./auth";
import { accountPasswordThrottled } from "./rate-limit";
import { normalizeEmail } from "./users";

/**
 * The signed-in person's own account (Akun): name, email, password, and signing out the other
 * devices. Changing the password or signing out others raises session_version, which ends every
 * session; the caller then gives this device a fresh one (setSessionCookie).
 */
export type AccountErrors = Partial<Record<"name" | "email" | "currentPassword" | "password" | "confirmPassword" | "form", string>>;

export function passwordProblems(password: string, confirmPassword: string): AccountErrors {
  const errors: AccountErrors = {};
  if (password.length < 12 || password.length > 128) errors.password = "Password 12–128 karakter.";
  else if (password !== confirmPassword) errors.confirmPassword = "Kedua password tidak sama.";
  return errors;
}

/** Checks the current password (throttled). Returns an error for the field, or null. */
export async function checkCurrentPassword(userId: string, currentPassword: string): Promise<string | null> {
  const throttled = accountPasswordThrottled(userId);
  if (throttled) return throttled;
  if (!currentPassword) return "Isi password Anda sekarang.";
  return (await passwordMatches(userId, currentPassword)) ? null : "Password sekarang tidak cocok.";
}

async function bumpSessions(user: AuthUser, set: Record<string, unknown> = {}): Promise<AuthUser> {
  await db.update(schema.users).set({ ...set, sessionVersion: sql.raw("session_version + 1"), updatedAt: new Date() }).where(eq(schema.users.id, user.id));
  const [row] = await db.select({ sessionVersion: schema.users.sessionVersion }).from(schema.users).where(eq(schema.users.id, user.id)).limit(1);
  return { ...user, sessionVersion: row?.sessionVersion ?? (user.sessionVersion ?? 1) + 1 };
}

/** A new password of the account's own choosing; other devices are signed out. */
export async function setOwnPassword(user: AuthUser, password: string): Promise<AuthUser> {
  const passwordHash = await Bun.password.hash(password, { algorithm: "argon2id" });
  const next = await bumpSessions(user, { passwordHash, mustChangePassword: false });
  return { ...next, mustChangePassword: false };
}

export async function signOutOtherDevices(user: AuthUser): Promise<AuthUser> {
  return bumpSessions(user);
}

/** Name (always) and email (with the current password). */
export async function updateOwnProfile(user: AuthUser, input: { name: string; email: string; currentPassword: string }): Promise<{ errors: AccountErrors } | { user: AuthUser }> {
  const errors: AccountErrors = {};
  const name = input.name.trim();
  const email = normalizeEmail(input.email);
  if (!name || name.length > 255) errors.name = "Nama wajib diisi (maksimal 255 karakter).";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) errors.email = "Masukkan alamat email yang valid.";
  const emailChanged = email !== normalizeEmail(user.email);
  if (!errors.email && emailChanged) {
    const [taken] = await db.select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.email, email), ne(schema.users.id, user.id))).limit(1);
    if (taken) errors.email = "Email ini sudah dipakai akun lain.";
    else {
      const problem = await checkCurrentPassword(user.id, input.currentPassword);
      if (problem) errors.currentPassword = problem;
    }
  }
  if (Object.keys(errors).length) return { errors };
  await db.update(schema.users).set({ name, email, updatedAt: new Date() }).where(eq(schema.users.id, user.id));
  return { user: { ...user, name, email } };
}

/** Audit entry about an account (entity "user"): password changed, two-step on/off, links sent. */
export async function auditAccount(eventType: string, userId: string, actorId: string | null, details: Record<string, unknown> = {}) {
  await db.insert(schema.auditLogs).values({
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    eventType, entityType: "user", entityId: userId, actorId, details, createdAt: new Date(),
  }).catch((error) => console.error("Audit log failed", error));
}
