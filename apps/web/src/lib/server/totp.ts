import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Two-step verification codes (RFC 6238 TOTP: HMAC-SHA1, 6 digits, 30-second steps), as every
 * authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Aegis…) makes them,
 * and the one-time recovery codes. Pure functions; storage lives in two-factor.ts.
 */

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const TOTP_PERIOD = 30;
export const TOTP_DIGITS = 6;
export const RECOVERY_CODE_COUNT = 10;

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index < 0) throw new Error("Not base32");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A new secret: 20 random bytes (160 bits, the RFC's recommendation), base32 as apps expect. */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function totpStep(now = Date.now()): number {
  return Math.floor(now / 1000 / TOTP_PERIOD);
}

/** The code for one 30-second step. */
export function totpCode(secret: string, step: number, digits = TOTP_DIGITS): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const binary = ((hmac[offset] & 127) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3];
  return String(binary % 10 ** digits).padStart(digits, "0");
}

/** "123 456" / "123-456" → "123456"; anything that is not six digits → "". */
export function normalizeTotpInput(input: string): string {
  const digits = String(input ?? "").replace(/[\s-]/g, "");
  return /^\d{6}$/.test(digits) ? digits : "";
}

/**
 * The step a code belongs to, or null. One step either side is accepted (a phone clock a little
 * off), and only steps after `lastStep`, so a code that was used once never works again.
 */
export function verifyTotp(secret: string, input: string, options: { now?: number; lastStep?: number; window?: number } = {}): number | null {
  const code = normalizeTotpInput(input);
  if (!code) return null;
  const current = totpStep(options.now);
  const window = options.window ?? 1;
  for (let step = current - window; step <= current + window; step++) {
    if (step <= (options.lastStep ?? 0)) continue;
    const expected = Buffer.from(totpCode(secret, step));
    if (timingSafeEqual(expected, Buffer.from(code))) return step;
  }
  return null;
}

/** otpauth:// link an authenticator app reads from the QR code. */
export function otpauthUri(secret: string, account: string, issuer = "Ngomten"): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({ secret, issuer, algorithm: "SHA1", digits: String(TOTP_DIGITS), period: String(TOTP_PERIOD) });
  return `otpauth://totp/${label}?${params}`;
}

/** "abcd2-efgh3" style: 10 characters, no look-alikes, a dash in the middle. */
export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: count }, () => {
    const bytes = randomBytes(10);
    const chars = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
    return `${chars.slice(0, 5)}-${chars.slice(5)}`;
  });
}

/** What a person types: any case, with or without the dash or spaces. */
export function normalizeRecoveryCode(input: string): string {
  return String(input ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function hashRecoveryCode(code: string): string {
  return createHash("sha256").update(`ngomten-recovery:${normalizeRecoveryCode(code)}`).digest("hex");
}
