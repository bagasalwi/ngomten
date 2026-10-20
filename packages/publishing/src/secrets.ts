import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Secrets of a social account (Instagram session + password, TikTok cookies, proxy) at rest:
 * AES-256-GCM, a fresh 12-byte IV per value, stored as "v1:<iv>:<tag>:<ciphertext>" (base64url).
 * The key is SOCIAL_SECRETS_KEY (32 bytes, base64); SOCIAL_SECRETS_KEY_OLD still decrypts during a
 * key rotation. Never log the plaintext or send it to the browser.
 */
export class SecretsUnavailableError extends Error {
  constructor(message = "Publikasi belum diaktifkan di server ini (SOCIAL_SECRETS_KEY belum diatur).") { super(message); }
}

function keyFrom(value: string | undefined): Buffer | null {
  if (!value) return null;
  const key = Buffer.from(value, "base64");
  return key.length === 32 ? key : null;
}

export function secretsKeys(env: Record<string, string | undefined> = process.env) {
  return { current: keyFrom(env.SOCIAL_SECRETS_KEY), old: keyFrom(env.SOCIAL_SECRETS_KEY_OLD) };
}

export const secretsConfigured = (env: Record<string, string | undefined> = process.env) => Boolean(secretsKeys(env).current);

export function encryptSecret(value: unknown, env: Record<string, string | undefined> = process.env): string {
  const { current } = secretsKeys(env);
  if (!current) throw new SecretsUnavailableError();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", current, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(":");
}

export function decryptSecret<T = unknown>(stored: string, env: Record<string, string | undefined> = process.env): T {
  const [version, iv, tag, data] = stored.split(":");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("Secret format not recognised");
  const { current, old } = secretsKeys(env);
  if (!current) throw new SecretsUnavailableError();
  for (const key of [current, old]) {
    if (!key) continue;
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
      decipher.setAuthTag(Buffer.from(tag, "base64url"));
      const plain = Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]);
      return JSON.parse(plain.toString("utf8")) as T;
    } catch { /* try the next key */ }
  }
  throw new Error("Secret could not be decrypted (wrong key or tampered value)");
}

/** "user:pass@host:port" → "host:port" (what the UI may show). */
export function proxyHint(proxy: string | null | undefined): string | null {
  if (!proxy) return null;
  const withoutScheme = proxy.replace(/^[a-z0-9]+:\/\//i, "");
  const host = withoutScheme.includes("@") ? withoutScheme.slice(withoutScheme.lastIndexOf("@") + 1) : withoutScheme;
  const parts = host.split(":");
  return (parts.length >= 4 ? parts.slice(0, 2) : parts.slice(0, 2)).join(":").slice(0, 255) || null;
}
