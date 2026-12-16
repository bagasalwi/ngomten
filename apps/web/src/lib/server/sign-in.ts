import { createHash, randomBytes } from "node:crypto";
import type { Cookies } from "@sveltejs/kit";
import { and, desc, eq, lt } from "drizzle-orm";
import { db, schema } from "@ngomten/database";
import { notifyPush } from "@ngomten/content-engine/src/push";
import { createSessionToken, isHttpsRequest, signValue, verifySignedValue, SESSION_COOKIE_NAME, type AuthUser } from "./auth";
import { clientAddress } from "./rate-limit";
import { composeMail, mailEnabled, appUrl, sendMail } from "./mail";
import { describeUserAgent } from "$lib/user-agent";
import { appTimeZone, timeZoneLabel } from "@ngomten/shared";

/**
 * Signing in, after the password was checked: either straight in, or (two-step verification on)
 * a short "waiting for the code" cookie first. Every finished sign-in is written to login_events;
 * a device that never signed in to this account before sends a notice (push and email).
 */
export const PENDING_COOKIE = "ngomten_2fa";
export const DEVICE_COOKIE = "ngomten_device";
const PENDING_TTL_S = 5 * 60;
const SESSION_DAYS = 7;
const HISTORY_DAYS = 180;

export interface SignInContext {
  cookies: Cookies;
  request: Request;
  url: URL;
  getClientAddress?: () => string;
}

interface PendingSignIn { uid: string; sv: number; exp: number }

const cookieOptions = (ctx: SignInContext, maxAge: number) => ({
  path: "/", httpOnly: true, sameSite: "lax" as const, secure: isHttpsRequest(ctx.request, ctx.url), maxAge,
});

/** The session cookie for this account on this device (also after a password change, to stay signed in here). */
export function setSessionCookie(ctx: SignInContext, user: AuthUser) {
  ctx.cookies.set(SESSION_COOKIE_NAME, createSessionToken(user, SESSION_DAYS), cookieOptions(ctx, SESSION_DAYS * 24 * 60 * 60));
}

/** The half-finished sign-in waiting for its code, or null (expired, tampered, none). */
export function pendingSignIn(cookies: Cookies, now = Date.now()): { userId: string; sessionVersion: number } | null {
  const value = verifySignedValue<PendingSignIn>(cookies.get(PENDING_COOKIE));
  if (!value || typeof value.uid !== "string" || value.exp * 1000 <= now) return null;
  return { userId: value.uid, sessionVersion: Number(value.sv) || 1 };
}

export function clearPendingSignIn(ctx: SignInContext) {
  ctx.cookies.delete(PENDING_COOKIE, { path: "/" });
}

/** Password was right: with two-step verification on, wait for the code; else sign in now. */
export async function beginSignIn(ctx: SignInContext, user: AuthUser, method: "password" | "link" = "password"): Promise<{ twoFactor: true } | { twoFactor: false; next: string | null }> {
  if (user.twoFactor) {
    const value: PendingSignIn = { uid: user.id, sv: user.sessionVersion ?? 1, exp: Math.floor(Date.now() / 1000) + PENDING_TTL_S };
    ctx.cookies.set(PENDING_COOKIE, signValue(value), cookieOptions(ctx, PENDING_TTL_S));
    return { twoFactor: true };
  }
  return { twoFactor: false, next: await completeSignIn(ctx, user, method) };
}

/** Sets the session, records the sign-in, and says where to go first ("/amankan-akun" when the account still needs that). */
export async function completeSignIn(ctx: SignInContext, user: AuthUser, method: "password" | "link" | "two_factor" | "recovery" | "app_qr"): Promise<string | null> {
  clearPendingSignIn(ctx);
  setSessionCookie(ctx, user);
  let device = ctx.cookies.get(DEVICE_COOKIE) || "";
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(device)) {
    device = randomBytes(18).toString("base64url");
    ctx.cookies.set(DEVICE_COOKIE, device, cookieOptions(ctx, 400 * 24 * 60 * 60));
  }
  const address = clientAddress(ctx.request, ctx.getClientAddress);
  const userAgent = (ctx.request.headers.get("user-agent") || "").slice(0, 255);
  await recordSignIn(user, { method, ip: address === "unknown" ? null : address.slice(0, 64), userAgent, deviceHash: deviceHash(device), origin: ctx.url.origin })
    .catch((error) => console.warn("[sign-in] not recorded:", error?.message || error));
  if (user.mustChangePassword) return "/amankan-akun";
  return null;
}

export const deviceHash = (device: string) => createHash("sha256").update(`ngomten-device:${device}`).digest("hex");

/** The device cookie's hash for this request (to mark "Perangkat ini" in the history). */
export const currentDeviceHash = (cookies: Cookies) => {
  const device = cookies.get(DEVICE_COOKIE);
  return device ? deviceHash(device) : null;
};

async function recordSignIn(user: AuthUser, input: { method: string; ip: string | null; userAgent: string; deviceHash: string; origin: string }, now = new Date()) {
  const [seenAny] = await db.select({ id: schema.loginEvents.id }).from(schema.loginEvents).where(eq(schema.loginEvents.userId, user.id)).limit(1);
  const [seenDevice] = await db.select({ id: schema.loginEvents.id }).from(schema.loginEvents)
    .where(and(eq(schema.loginEvents.userId, user.id), eq(schema.loginEvents.deviceHash, input.deviceHash))).limit(1);
  await db.insert(schema.loginEvents).values({
    id: `lgn_${now.getTime()}_${randomBytes(4).toString("hex")}`,
    userId: user.id, method: input.method, ip: input.ip, userAgent: input.userAgent || null, deviceHash: input.deviceHash, createdAt: now,
  });
  await db.delete(schema.loginEvents).where(and(eq(schema.loginEvents.userId, user.id), lt(schema.loginEvents.createdAt, new Date(now.getTime() - HISTORY_DAYS * 86_400_000))));
  // The very first recorded sign-in of an account is not "new": there is nothing to compare with.
  if (seenAny && !seenDevice) void newDeviceNotice(user, input, now);
}

const timeText = (date: Date, timeZone = appTimeZone()) => new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone }).format(date) + ` ${timeZoneLabel(timeZone, date)}`;

async function newDeviceNotice(user: AuthUser, input: { ip: string | null; userAgent: string; origin: string }, now: Date) {
  const device = describeUserAgent(input.userAgent);
  const where = input.ip ? `${device}, alamat ${input.ip}` : device;
  void notifyPush({
    type: "security", workspaceId: "", userIds: [user.id], urgency: "high",
    message: { title: "Masuk dari perangkat baru", body: `${where} · ${timeText(now)}`, url: "/akun", tag: "security-sign-in" },
  });
  if (!mailEnabled()) return;
  await sendMail(composeMail({
    to: user.email,
    subject: "Ngomten: masuk dari perangkat baru",
    title: "Akun Anda dipakai masuk dari perangkat baru",
    paragraphs: [
      `Halo ${user.name}, akun @${user.username} baru saja masuk ke Ngomten dari ${where} (${timeText(now)}).`,
      "Kalau ini Anda, abaikan email ini. Kalau bukan, buka halaman Akun, ganti password, lalu keluarkan semua perangkat lain.",
    ],
    button: { label: "Buka halaman Akun", url: appUrl("/akun", input.origin) },
  }));
}

export interface SignInEvent {
  id: string;
  method: string;
  ip: string | null;
  device: string;
  createdAt: Date;
  current: boolean;
}

/** The account's latest sign-ins, newest first, for the account page. */
export async function recentSignIns(userId: string, currentHash: string | null, limit = 15): Promise<SignInEvent[]> {
  const rows = await db.select().from(schema.loginEvents).where(eq(schema.loginEvents.userId, userId)).orderBy(desc(schema.loginEvents.createdAt)).limit(limit).catch(() => []);
  let marked = false;
  return rows.map((row) => {
    // "Perangkat ini" on the newest sign-in of this device only.
    const current = !marked && Boolean(currentHash) && row.deviceHash === currentHash;
    if (current) marked = true;
    return { id: row.id, method: row.method, ip: row.ip, device: describeUserAgent(row.userAgent), createdAt: new Date(row.createdAt), current };
  });
}
