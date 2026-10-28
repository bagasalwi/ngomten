/**
 * Web Push without a dependency: VAPID (RFC 8292) and the aes128gcm payload encryption of
 * RFC 8291 / RFC 8188, on node:crypto (Bun and Node). One record, so payloads stay under ~3.9 KB.
 *
 * Keys are base64url: the VAPID public key is the uncompressed P-256 point (65 bytes, what the
 * browser's applicationServerKey takes), the private key the 32-byte scalar. Generate a pair with
 * `bun scripts/generate-vapid-keys.ts`.
 */
import { createCipheriv, createECDH, createHmac, createPrivateKey, randomBytes, sign } from "node:crypto";

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  /** "mailto:…" or an https URL: who the push service may contact about this sender. */
  subject: string;
}

export interface PushSubscriptionKeys {
  endpoint: string;
  /** The browser's P-256 key (base64url, 65 bytes). */
  p256dh: string;
  /** The browser's auth secret (base64url, 16 bytes). */
  auth: string;
}

export interface WebPushResult {
  ok: boolean;
  status: number;
  /** The push service says the subscription no longer exists (404/410): delete it. */
  gone: boolean;
  error?: string;
}

const RECORD_SIZE = 4096;
/** The largest payload one 4096-byte record holds (minus the delimiter and the 16-byte tag). */
export const MAX_PAYLOAD_BYTES = RECORD_SIZE - 16 - 1 - 86;

export const b64url = {
  encode: (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url"),
  decode: (value: string) => Buffer.from(String(value || "").replace(/=+$/, ""), "base64url"),
};

/** A usable VAPID configuration, or why not. */
export function checkVapidKeys(keys: Partial<VapidKeys>): string | null {
  const publicKey = b64url.decode(keys.publicKey || "");
  const privateKey = b64url.decode(keys.privateKey || "");
  if (publicKey.length !== 65 || publicKey[0] !== 4) return "VAPID_PUBLIC_KEY harus kunci publik P-256 (65 byte, base64url).";
  if (privateKey.length < 1 || privateKey.length > 32) return "VAPID_PRIVATE_KEY harus kunci privat P-256 (32 byte, base64url).";
  if (!/^(mailto:\S+@\S+|https:\/\/\S+)$/.test(keys.subject || "")) return "VAPID_SUBJECT harus mailto:alamat@email atau https://….";
  try {
    // The private key must belong to the public key.
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(leftPad(privateKey, 32));
    if (!ecdh.getPublicKey().equals(publicKey)) return "VAPID_PRIVATE_KEY bukan pasangan VAPID_PUBLIC_KEY.";
  } catch {
    return "VAPID_PRIVATE_KEY tidak valid.";
  }
  return null;
}

export function generateVapidKeys(): { publicKey: string; privateKey: string } {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return { publicKey: b64url.encode(ecdh.getPublicKey()), privateKey: b64url.encode(leftPad(ecdh.getPrivateKey(), 32)) };
}

function leftPad(bytes: Uint8Array, length: number): Buffer {
  if (bytes.length >= length) return Buffer.from(bytes);
  return Buffer.concat([Buffer.alloc(length - bytes.length), bytes]);
}

/** The VAPID JWT for one push service (aud = the endpoint's origin), valid 12 hours. */
export function vapidJwt(endpoint: string, keys: VapidKeys, now = Date.now()): string {
  const publicKey = b64url.decode(keys.publicKey);
  const header = b64url.encode(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64url.encode(Buffer.from(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: keys.subject })));
  const key = createPrivateKey({
    format: "jwk",
    key: { kty: "EC", crv: "P-256", d: b64url.encode(leftPad(b64url.decode(keys.privateKey), 32)), x: b64url.encode(publicKey.subarray(1, 33)), y: b64url.encode(publicKey.subarray(33, 65)) },
  });
  const signature = sign("sha256", Buffer.from(`${header}.${claims}`), { key, dsaEncoding: "ieee-p1363" });
  return `${header}.${claims}.${b64url.encode(signature)}`;
}

const hmac = (key: Uint8Array, data: Uint8Array) => createHmac("sha256", key).update(data).digest();
const text = (value: string) => Buffer.from(value, "utf8");

/**
 * The aes128gcm body for one subscription (RFC 8291). `salt` and `localPrivateKey` are for tests
 * (the RFC's example); otherwise both are fresh for every message.
 */
export function encryptPayload(payload: Uint8Array, keys: Pick<PushSubscriptionKeys, "p256dh" | "auth">, options: { salt?: Uint8Array; localPrivateKey?: Uint8Array } = {}): Buffer {
  const userAgentPublic = b64url.decode(keys.p256dh);
  const authSecret = b64url.decode(keys.auth);
  if (userAgentPublic.length !== 65 || userAgentPublic[0] !== 4) throw new Error("Invalid p256dh key");
  if (authSecret.length < 16) throw new Error("Invalid auth secret");
  if (payload.length > MAX_PAYLOAD_BYTES) throw new Error("Push payload too large");
  const ecdh = createECDH("prime256v1");
  if (options.localPrivateKey) ecdh.setPrivateKey(Buffer.from(options.localPrivateKey));
  else ecdh.generateKeys();
  const serverPublic = ecdh.getPublicKey();
  const sharedSecret = ecdh.computeSecret(userAgentPublic);
  // ikm = HKDF(auth secret, ecdh secret, "WebPush: info" || ua public || as public), 32 bytes.
  const prkKey = hmac(authSecret, sharedSecret);
  const ikm = hmac(prkKey, Buffer.concat([text("WebPush: info\0"), userAgentPublic, serverPublic, Buffer.from([1])])).subarray(0, 32);
  const salt = Buffer.from(options.salt ?? randomBytes(16));
  const prk = hmac(salt, ikm);
  const contentKey = hmac(prk, Buffer.concat([text("Content-Encoding: aes128gcm\0"), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([text("Content-Encoding: nonce\0"), Buffer.from([1])])).subarray(0, 12);
  const cipher = createCipheriv("aes-128-gcm", contentKey, nonce);
  // One record: the payload, then the last-record delimiter (2), no padding.
  const encrypted = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(RECORD_SIZE);
  return Buffer.concat([salt, recordSize, Buffer.from([serverPublic.length]), serverPublic, encrypted]);
}

export interface SendOptions {
  /** Seconds the push service keeps the message for an offline device. */
  ttl?: number;
  urgency?: "very-low" | "low" | "normal" | "high";
  timeoutMs?: number;
  fetch?: typeof fetch;
  now?: number;
}

/** Keys and endpoint a push can be sent with (a row without them can never work again). */
export function usableSubscription(subscription: PushSubscriptionKeys): boolean {
  const key = b64url.decode(subscription.p256dh);
  if (key.length !== 65 || key[0] !== 4 || b64url.decode(subscription.auth).length < 16) return false;
  try { return new URL(subscription.endpoint).protocol === "https:"; } catch { return false; }
}

/** Sends one push message. Never throws: network trouble comes back as `{ ok: false, status: 0 }`. */
export async function sendWebPush(subscription: PushSubscriptionKeys, payload: string | Uint8Array, vapid: VapidKeys, options: SendOptions = {}): Promise<WebPushResult> {
  if (!usableSubscription(subscription)) return { ok: false, status: 0, gone: true, error: "Invalid subscription keys" };
  try {
    const body = encryptPayload(typeof payload === "string" ? text(payload) : payload, subscription);
    const response = await (options.fetch ?? fetch)(subscription.endpoint, {
      method: "POST",
      headers: {
        TTL: String(Math.max(0, Math.floor(options.ttl ?? 24 * 3600))),
        Urgency: options.urgency ?? "normal",
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        Authorization: `vapid t=${vapidJwt(subscription.endpoint, vapid, options.now)}, k=${vapid.publicKey}`,
      },
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(options.timeoutMs ?? 5000),
    });
    const ok = response.status >= 200 && response.status < 300;
    const errorText = ok ? undefined : (await response.text().catch(() => "")).slice(0, 200) || `HTTP ${response.status}`;
    return { ok, status: response.status, gone: response.status === 404 || response.status === 410, ...(errorText ? { error: errorText } : {}) };
  } catch (error) {
    return { ok: false, status: 0, gone: false, error: error instanceof Error ? error.message : String(error) };
  }
}
