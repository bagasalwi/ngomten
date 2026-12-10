import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import QRCode from "qrcode";
import { appSettings, db, schema } from "@ngomten/database";
import { sessionSecret, type AuthUser } from "./auth";
import { generateRecoveryCodes, generateTotpSecret, hashRecoveryCode, normalizeRecoveryCode, otpauthUri, verifyTotp } from "./totp";

/**
 * Two-step verification (0050 user_two_factor). The secret is encrypted with AES-256-GCM under a
 * key derived from SESSION_SECRET (changing that secret ends every session and makes the stored
 * secrets unreadable: people then sign in with a recovery code, or the App Admin turns it off).
 */

function secretKey(): Buffer {
  return createHash("sha256").update(`ngomten-two-factor:${sessionSecret()}`).digest();
}

export function encryptTotpSecret(secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const data = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(":");
}

export function decryptTotpSecret(stored: string): string | null {
  try {
    const [version, iv, tag, data] = stored.split(":");
    if (version !== "v1" || !iv || !tag || !data) return null;
    const decipher = createDecipheriv("aes-256-gcm", secretKey(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

async function readRow(userId: string) {
  const [row] = await db.select().from(schema.userTwoFactor).where(eq(schema.userTwoFactor.userId, userId)).limit(1);
  return row ?? null;
}

const codesOf = (raw: unknown): string[] => {
  let value = raw;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { value = []; }
  }
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
};

export interface TwoFactorStatus {
  enabled: boolean;
  enabledAt: Date | null;
  recoveryCodesLeft: number;
}

export async function twoFactorStatus(userId: string): Promise<TwoFactorStatus> {
  const row = await readRow(userId).catch(() => null);
  if (!row?.enabledAt) return { enabled: false, enabledAt: null, recoveryCodesLeft: 0 };
  return { enabled: true, enabledAt: new Date(row.enabledAt), recoveryCodesLeft: codesOf(row.recoveryCodes).length };
}

/** Step 1: a new secret (not active yet) and the QR code an authenticator app scans. */
export async function startTwoFactorSetup(user: Pick<AuthUser, "id" | "username" | "email">, now = new Date()) {
  const existing = await readRow(user.id);
  if (existing?.enabledAt) return { error: "Verifikasi dua langkah sudah aktif." } as const;
  const secret = generateTotpSecret();
  const values = { secret: encryptTotpSecret(secret), enabledAt: null, recoveryCodes: [] as string[], lastStep: 0, updatedAt: now };
  if (existing) await db.update(schema.userTwoFactor).set(values).where(eq(schema.userTwoFactor.userId, user.id));
  else await db.insert(schema.userTwoFactor).values({ userId: user.id, createdAt: now, ...values });
  const uri = otpauthUri(secret, user.username || user.email);
  // A PNG data URL: shown as an <img>, never as markup.
  const qrDataUrl = await QRCode.toDataURL(uri, { margin: 1, width: 352, errorCorrectionLevel: "M", color: { dark: "#1a1a1a", light: "#ffffff" } });
  return { secret, uri, qrDataUrl } as const;
}

/** Step 2: the first code from the app turns it on and returns the recovery codes (shown once). */
export async function confirmTwoFactorSetup(userId: string, code: string, now = new Date()) {
  const row = await readRow(userId);
  if (!row) return { error: "Mulai lagi dari “Aktifkan”." } as const;
  if (row.enabledAt) return { error: "Verifikasi dua langkah sudah aktif." } as const;
  const secret = decryptTotpSecret(row.secret);
  const step = secret ? verifyTotp(secret, code, { now: now.getTime() }) : null;
  if (step === null) return { error: "Kode tidak cocok. Pakai kode yang sedang tampil di aplikasi autentikator." } as const;
  const codes = generateRecoveryCodes();
  await db.update(schema.userTwoFactor).set({ enabledAt: now, lastStep: step, recoveryCodes: codes.map(hashRecoveryCode), updatedAt: now })
    .where(eq(schema.userTwoFactor.userId, userId));
  return { recoveryCodes: codes } as const;
}

export async function newRecoveryCodes(userId: string, now = new Date()) {
  const codes = generateRecoveryCodes();
  await db.update(schema.userTwoFactor).set({ recoveryCodes: codes.map(hashRecoveryCode), updatedAt: now }).where(eq(schema.userTwoFactor.userId, userId));
  return codes;
}

export async function disableTwoFactor(userId: string) {
  await db.delete(schema.userTwoFactor).where(eq(schema.userTwoFactor.userId, userId));
}

/**
 * The code typed at sign-in: a code from the app (a used one never works twice) or a recovery
 * code (each works once). Returns how it was verified, or null.
 */
export async function verifyTwoFactorCode(userId: string, input: string, now = new Date()): Promise<"two_factor" | "recovery" | null> {
  const row = await readRow(userId);
  if (!row?.enabledAt) return null;
  const secret = decryptTotpSecret(row.secret);
  const step = secret ? verifyTotp(secret, input, { now: now.getTime(), lastStep: Number(row.lastStep) || 0 }) : null;
  if (step !== null) {
    await db.update(schema.userTwoFactor).set({ lastStep: step, updatedAt: now }).where(eq(schema.userTwoFactor.userId, userId));
    return "two_factor";
  }
  const normalized = normalizeRecoveryCode(input);
  if (normalized.length !== 10) return null;
  const hash = hashRecoveryCode(normalized);
  const codes = codesOf(row.recoveryCodes);
  if (!codes.includes(hash)) return null;
  await db.update(schema.userTwoFactor).set({ recoveryCodes: codes.filter((item) => item !== hash), updatedAt: now }).where(eq(schema.userTwoFactor.userId, userId));
  return "recovery";
}

// ── App setting: two-step verification required for App Admins ──────────────────────────────

const SETTING_KEY = "auth_security";
export interface AuthSecuritySettings {
  /** App Admins must turn on two-step verification before anything else opens. */
  requireTwoFactorForAdmins: boolean;
}
const DEFAULT_SETTINGS: AuthSecuritySettings = { requireTwoFactorForAdmins: false };

let cached: { value: AuthSecuritySettings; at: number } | null = null;

export async function getAuthSecuritySettings(now = Date.now()): Promise<AuthSecuritySettings> {
  if (cached && now - cached.at < 30_000) return cached.value;
  let value = DEFAULT_SETTINGS;
  try {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, SETTING_KEY)).limit(1);
    const raw = (row?.value ?? {}) as Partial<AuthSecuritySettings>;
    value = { requireTwoFactorForAdmins: raw.requireTwoFactorForAdmins === true };
  } catch {
    value = DEFAULT_SETTINGS;
  }
  cached = { value, at: now };
  return value;
}

export async function saveAuthSecuritySettings(value: AuthSecuritySettings) {
  const clean = { requireTwoFactorForAdmins: value.requireTwoFactorForAdmins === true };
  await db.insert(appSettings).values({ key: SETTING_KEY, value: clean, description: "Akun & keamanan (0050)", updatedAt: new Date() })
    .onDuplicateKeyUpdate({ set: { value: clean, updatedAt: new Date() } });
  cached = { value: clean, at: Date.now() };
  return clean;
}

/** Whether this signed-in account still has to turn on two-step verification. */
export async function twoFactorSetupRequired(user: AuthUser | null): Promise<boolean> {
  if (!user || user.twoFactor || user.role !== "admin") return false;
  return (await getAuthSecuritySettings()).requireTwoFactorForAdmins;
}
