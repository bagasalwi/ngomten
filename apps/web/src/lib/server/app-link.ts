import { randomBytes } from "node:crypto";

/**
 * Masuk di aplikasi: a signed-in person shows a QR code on the web (Aplikasi Android), the phone
 * app scans it and gets its own session. The code is one-time, lives two minutes, and only in this
 * process's memory (a restart drops open codes, which only means "make a new one").
 */
export const APP_LINK_TTL_MS = 2 * 60_000;

interface PendingLink { userId: string; sessionVersion: number; expiresAt: number }
const pending = new Map<string, PendingLink>();

function sweep(now: number) {
  for (const [code, link] of pending) if (link.expiresAt <= now) pending.delete(code);
}

/** A new code for this account; an older open one of the same account stops working. */
export function createAppLink(user: { id: string; sessionVersion?: number }, now = Date.now()): { code: string; expiresAt: number } {
  sweep(now);
  for (const [code, link] of pending) if (link.userId === user.id) pending.delete(code);
  const code = randomBytes(24).toString("base64url");
  const expiresAt = now + APP_LINK_TTL_MS;
  pending.set(code, { userId: user.id, sessionVersion: user.sessionVersion ?? 1, expiresAt });
  return { code, expiresAt };
}

/** The account behind a code, once: used or expired codes answer null. */
export function redeemAppLink(code: string, now = Date.now()): { userId: string; sessionVersion: number } | null {
  sweep(now);
  const link = pending.get(code);
  if (!link) return null;
  pending.delete(code);
  return { userId: link.userId, sessionVersion: link.sessionVersion };
}

/** What the QR code holds: the app opens ngomten://masuk links (scanned, or tapped on the phone). */
export function appLinkUrl(origin: string, code: string): string {
  return `ngomten://masuk?server=${encodeURIComponent(origin)}&code=${encodeURIComponent(code)}`;
}
