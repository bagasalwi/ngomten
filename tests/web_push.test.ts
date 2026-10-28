import { describe, expect, test } from "bun:test";
import { createDecipheriv, createECDH, createHmac, createPublicKey, verify } from "node:crypto";
import { b64url, checkVapidKeys, encryptPayload, generateVapidKeys, sendWebPush, vapidJwt, MAX_PAYLOAD_BYTES } from "../packages/content-engine/src/push/web-push";

/** Web Push protocol (RFC 8291 encryption, RFC 8292 VAPID) without a dependency. */

const hmac = (key: Uint8Array, data: Uint8Array) => createHmac("sha256", key).update(data).digest();

/** The browser's side of RFC 8291: what a push message decrypts to with the subscription's private key. */
function decrypt(body: Buffer, userAgentPrivate: Buffer, authSecret: Buffer): string {
  const salt = body.subarray(0, 16);
  const idLength = body[20];
  const serverPublic = body.subarray(21, 21 + idLength);
  const ciphertext = body.subarray(21 + idLength);
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(userAgentPrivate);
  const userAgentPublic = ecdh.getPublicKey();
  const prkKey = hmac(authSecret, ecdh.computeSecret(serverPublic));
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from("WebPush: info\0"), userAgentPublic, serverPublic, Buffer.from([1])])).subarray(0, 32);
  const prk = hmac(salt, ikm);
  const key = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: aes128gcm\0"), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: nonce\0"), Buffer.from([1])])).subarray(0, 12);
  const decipher = createDecipheriv("aes-128-gcm", key, nonce);
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  const record = Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - 16)), decipher.final()]);
  expect(record.at(-1)).toBe(2); // last-record delimiter, no padding
  return record.subarray(0, -1).toString("utf8");
}

function browserKeys() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = Buffer.from("0123456789abcdef");
  return { privateKey: ecdh.getPrivateKey(), p256dh: b64url.encode(ecdh.getPublicKey()), auth: b64url.encode(auth), authBytes: auth };
}

const vapid = { ...generateVapidKeys(), subject: "mailto:admin@example.invalid" };

describe("payload encryption (aes128gcm)", () => {
  test("RFC 8291 section 5 / appendix A example, byte for byte", () => {
    const body = encryptPayload(
      b64url.decode("V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24"),
      { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" },
      { salt: b64url.decode("DGv6ra1nlYgDCS1FRnbzlw"), localPrivateKey: b64url.decode("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw") },
    );
    expect(b64url.encode(body)).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml" +
      "mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT" +
      "pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });

  test("a browser decrypts what we send; every message gets a fresh salt and key", () => {
    const keys = browserKeys();
    const message = JSON.stringify({ title: "Konten siap", body: "Rilis musim 2 diumumkan — cek caption-nya." });
    const first = encryptPayload(Buffer.from(message), keys);
    const second = encryptPayload(Buffer.from(message), keys);
    expect(decrypt(first, keys.privateKey, keys.authBytes)).toBe(message);
    expect(first.subarray(0, 16).equals(second.subarray(0, 16))).toBe(false);
    expect(first.readUInt32BE(16)).toBe(4096);
    expect(first[20]).toBe(65);
  });

  test("refuses keys that are not a browser's and payloads over one record", () => {
    const keys = browserKeys();
    expect(() => encryptPayload(Buffer.from("x"), { p256dh: "AAAA", auth: keys.auth })).toThrow();
    expect(() => encryptPayload(Buffer.from("x"), { p256dh: keys.p256dh, auth: "AAAA" })).toThrow();
    expect(() => encryptPayload(Buffer.alloc(MAX_PAYLOAD_BYTES + 1), keys)).toThrow();
    expect(encryptPayload(Buffer.alloc(MAX_PAYLOAD_BYTES), keys).length).toBeLessThanOrEqual(4096);
  });
});

describe("VAPID", () => {
  test("ES256 JWT for the push service's origin, signed by the private key", () => {
    const now = Date.parse("2026-10-28T10:00:00Z");
    const jwt = vapidJwt("https://fcm.googleapis.com/fcm/send/abc:def", vapid, now);
    const [header, claims, signature] = jwt.split(".");
    expect(JSON.parse(b64url.decode(header).toString())).toEqual({ typ: "JWT", alg: "ES256" });
    const body = JSON.parse(b64url.decode(claims).toString());
    expect(body.aud).toBe("https://fcm.googleapis.com");
    expect(body.sub).toBe("mailto:admin@example.invalid");
    expect(body.exp - now / 1000).toBe(12 * 3600);
    const point = b64url.decode(vapid.publicKey);
    const key = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: b64url.encode(point.subarray(1, 33)), y: b64url.encode(point.subarray(33)) } });
    expect(b64url.decode(signature).length).toBe(64);
    expect(verify("sha256", Buffer.from(`${header}.${claims}`), { key, dsaEncoding: "ieee-p1363" }, b64url.decode(signature))).toBe(true);
  });

  test("keys are checked: a pair, a P-256 point, a contact subject", () => {
    expect(checkVapidKeys(vapid)).toBeNull();
    expect(b64url.decode(vapid.privateKey).length).toBe(32);
    expect(checkVapidKeys({ ...vapid, privateKey: generateVapidKeys().privateKey })).toContain("bukan pasangan");
    expect(checkVapidKeys({ ...vapid, publicKey: "abc" })).toContain("VAPID_PUBLIC_KEY");
    expect(checkVapidKeys({ ...vapid, subject: "admin" })).toContain("VAPID_SUBJECT");
    expect(checkVapidKeys({ ...vapid, subject: "https://mokusocial.example" })).toBeNull();
  });
});

describe("sending", () => {
  const keys = browserKeys();
  const subscription = { endpoint: "https://fcm.googleapis.com/fcm/send/device-1", p256dh: keys.p256dh, auth: keys.auth };

  test("POSTs the encrypted body with TTL, urgency and the VAPID authorization", async () => {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const fetch = (async (url: string, init: RequestInit) => { seen.push({ url, init }); return new Response(null, { status: 201 }); }) as unknown as typeof globalThis.fetch;
    const result = await sendWebPush(subscription, '{"title":"Tes"}', vapid, { fetch, ttl: 600, urgency: "high" });
    expect(result).toEqual({ ok: true, status: 201, gone: false });
    const headers = seen[0].init.headers as Record<string, string>;
    expect(seen[0].url).toBe(subscription.endpoint);
    expect(headers.TTL).toBe("600");
    expect(headers.Urgency).toBe("high");
    expect(headers["Content-Encoding"]).toBe("aes128gcm");
    expect(headers.Authorization).toMatch(new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${vapid.publicKey}$`));
    expect(decrypt(Buffer.from(seen[0].init.body as Uint8Array), keys.privateKey, keys.authBytes)).toBe('{"title":"Tes"}');
  });

  test("404 and 410 mean the subscription is gone; other answers and network errors never throw", async () => {
    const answer = (status: number) => (async () => new Response("nope", { status })) as unknown as typeof globalThis.fetch;
    expect(await sendWebPush(subscription, "x", vapid, { fetch: answer(410) })).toMatchObject({ ok: false, gone: true, status: 410 });
    expect(await sendWebPush(subscription, "x", vapid, { fetch: answer(404) })).toMatchObject({ ok: false, gone: true });
    expect(await sendWebPush(subscription, "x", vapid, { fetch: answer(429) })).toMatchObject({ ok: false, gone: false, status: 429, error: "nope" });
    const offline = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof globalThis.fetch;
    expect(await sendWebPush(subscription, "x", vapid, { fetch: offline })).toMatchObject({ ok: false, gone: false, status: 0, error: "fetch failed" });
    // Keys that can never work (a sanitized snapshot blanks them) count as gone: the row is deleted.
    expect(await sendWebPush({ ...subscription, p256dh: "broken" }, "x", vapid, { fetch: answer(201) })).toMatchObject({ ok: false, status: 0, gone: true });
    expect(await sendWebPush({ endpoint: "https://push.invalid/sanitized", p256dh: "", auth: "" }, "x", vapid, { fetch: answer(201) })).toMatchObject({ gone: true });
  });

  test("a push service that hangs is given up after the timeout", async () => {
    const hang = ((_url: string, init: RequestInit) => new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason)))) as unknown as typeof globalThis.fetch;
    const started = Date.now();
    const result = await sendWebPush(subscription, "x", vapid, { fetch: hang, timeoutMs: 50 });
    expect(result.ok).toBe(false);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
