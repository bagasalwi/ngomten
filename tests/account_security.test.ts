import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";

// Sessions and two-step secrets are keyed on SESSION_SECRET.
process.env.SESSION_SECRET ||= "test-session-secret-account-security";

import { createSessionToken, signValue, verifySignedValue } from "../apps/web/src/lib/server/auth";
import {
  base32Decode, base32Encode, generateRecoveryCodes, hashRecoveryCode, normalizeRecoveryCode, normalizeTotpInput,
  otpauthUri, totpCode, totpStep, verifyTotp,
} from "../apps/web/src/lib/server/totp";
import { decryptTotpSecret, encryptTotpSecret, saveAuthSecuritySettings } from "../apps/web/src/lib/server/two-factor";
import { appUrl, composeMail, mailConfig, sendMail, setMailTransport, type MailMessage } from "../apps/web/src/lib/server/mail";
import { passwordProblems } from "../apps/web/src/lib/server/account";
import { pendingSignIn, PENDING_COOKIE } from "../apps/web/src/lib/server/sign-in";
import { describeUserAgent } from "../apps/web/src/lib/user-agent";
import { addMemberByEmail, resetPassword } from "../apps/web/src/lib/server/members";

/** Akun & keamanan (0050): two-step codes, the sign-in flow, forced password change, email links. */
let rows: Record<string, any[]> = {};
const fake = useFakeDb((table) => {
  const s = fake.schema;
  if (table === s.users) return rows.users || [];
  if (table === s.userTwoFactor) return rows.twoFactor || [];
  if (table === s.loginEvents) return rows.loginEvents || [];
  if (table === s.authTokens) return rows.authTokens || [];
  if (table === s.workspaces) return rows.workspaces || [];
  if (table === s.workspaceMembers) return rows.members || [];
  if (table === s.workspaceInvites) return rows.invites || [];
  return [];
});
const writesTo = (table: unknown, kind: string) => fake.writes.filter((write) => write.table === table && write.kind === kind);

const sent: MailMessage[] = [];
const SMTP_ENV = { SMTP_HOST: "smtp.test", SMTP_USER: "no-reply@test.id", SMTP_PASSWORD: "s3cret-pass", MAIL_FROM: "Ngomten <no-reply@test.id>" };
function withMail(on: boolean) {
  for (const [key, value] of Object.entries(SMTP_ENV)) {
    if (on) process.env[key] = value;
    else delete process.env[key];
  }
}
setMailTransport({ async send(_config, message) { sent.push(message); } });
afterAll(() => { setMailTransport(null); withMail(false); });

function cookieJar(initial: Record<string, string> = {}) {
  const jar = new Map(Object.entries(initial));
  const set: Record<string, string> = {};
  return {
    jar, set,
    cookies: {
      get: (name: string) => jar.get(name),
      set: (name: string, value: string) => { set[name] = value; jar.set(name, value); },
      delete: (name: string) => { set[name] = ""; jar.delete(name); },
    } as any,
  };
}

// Addresses from 198.18.0.0/15 only: the sign-in limiter is shared by every test file in one run.
function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`http://localhost${path}`, { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost", "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0", ...headers }, body: JSON.stringify(body) });
}

// RFC 6238 appendix B, SHA-1: the seed "12345678901234567890".
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("two-step codes (TOTP)", () => {
  test("matches the RFC 6238 test vectors (last six digits)", () => {
    expect(RFC_SECRET).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(totpCode(RFC_SECRET, totpStep(59_000), 8)).toBe("94287082");
    expect(totpCode(RFC_SECRET, totpStep(59_000))).toBe("287082");
    expect(totpCode(RFC_SECRET, totpStep(1_111_111_109_000))).toBe("081804");
    expect(totpCode(RFC_SECRET, totpStep(1_234_567_890_000))).toBe("005924");
    expect(totpCode(RFC_SECRET, totpStep(20_000_000_000_000), 8)).toBe("65353130");
  });

  test("base32 round-trips; codes typed with spaces still count", () => {
    const bytes = Buffer.from([0, 1, 2, 250, 255, 17, 99]);
    expect(base32Decode(base32Encode(bytes)).equals(bytes)).toBe(true);
    expect(normalizeTotpInput("287 082")).toBe("287082");
    expect(normalizeTotpInput("28708")).toBe("");
    expect(normalizeTotpInput("abcdef")).toBe("");
  });

  test("one step of clock drift either side; a used step never again", () => {
    const now = 1_234_567_890_000;
    const step = totpStep(now);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step), { now })).toBe(step);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 1), { now })).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 1), { now })).toBe(step + 1);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 2), { now })).toBeNull();
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step), { now, lastStep: step })).toBeNull();
  });

  test("the QR link names the app and the account", () => {
    const uri = otpauthUri("ABC234", "rina");
    expect(uri.startsWith("otpauth://totp/Ngomten%3Arina?")).toBe(true);
    expect(new URL(uri).searchParams.get("issuer")).toBe("Ngomten");
    expect(new URL(uri).searchParams.get("secret")).toBe("ABC234");
  });

  test("recovery codes: ten, readable, typed in any form, stored as hashes", () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(/^[a-z2-9]{5}-[a-z2-9]{5}$/);
    expect(normalizeRecoveryCode(" ABCDE-fghjk ")).toBe("abcdefghjk");
    expect(hashRecoveryCode("abcde-fghjk")).toBe(hashRecoveryCode("ABCDEFGHJK"));
    expect(hashRecoveryCode("abcde-fghjk")).toMatch(/^[0-9a-f]{64}$/);
  });

  test("the stored secret is encrypted; a tampered value is unreadable", () => {
    const stored = encryptTotpSecret(RFC_SECRET);
    expect(stored.startsWith("v1:")).toBe(true);
    expect(stored).not.toContain(RFC_SECRET);
    expect(decryptTotpSecret(stored)).toBe(RFC_SECRET);
    const parts = stored.split(":");
    parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith("A") ? "BB" : "AA");
    expect(decryptTotpSecret(parts.join(":"))).toBeNull();
  });
});

describe("small pieces", () => {
  test("signed values: tampering and expiry are refused", () => {
    const token = signValue({ uid: "usr_1", sv: 2, exp: Math.floor(Date.now() / 1000) + 60 });
    expect(verifySignedValue<{ uid: string }>(token)?.uid).toBe("usr_1");
    const [payload, signature] = token.split(".");
    expect(verifySignedValue(`${payload}x.${signature}`)).toBeNull();
    expect(pendingSignIn(cookieJar({ [PENDING_COOKIE]: token }).cookies)).toEqual({ userId: "usr_1", sessionVersion: 2 });
    const old = signValue({ uid: "usr_1", sv: 2, exp: Math.floor(Date.now() / 1000) - 1 });
    expect(pendingSignIn(cookieJar({ [PENDING_COOKIE]: old }).cookies)).toBeNull();
    // A session token is not a pending sign-in (different signing context).
    expect(verifySignedValue(createSessionToken({ id: "usr_1", username: "a", name: "A", email: "a@x", role: "editor" }))).toBeNull();
  });

  test("password rules", () => {
    expect(passwordProblems("pendek", "pendek").password).toBeTruthy();
    expect(passwordProblems("cukup panjang sekali", "cukup panjang sekal").confirmPassword).toBeTruthy();
    expect(passwordProblems("cukup panjang sekali", "cukup panjang sekali")).toEqual({});
  });

  test("browser names for the sign-in history", () => {
    expect(describeUserAgent("Ngomten-Android/0.6.0 (Android 14; Pixel 7)")).toBe("Aplikasi Ngomten · Android");
    expect(describeUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36")).toBe("Chrome · Windows");
    expect(describeUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")).toBe("Safari · iPhone");
    expect(describeUserAgent("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36 EdgA/130.0")).toBe("Edge · Android");
    expect(describeUserAgent("")).toBe("Perangkat tidak dikenal");
  });

  test("email settings: off without SMTP_HOST; errors never carry the password; markup is escaped", async () => {
    expect(mailConfig({})).toBeNull();
    expect(mailConfig({ SMTP_HOST: "h", SMTP_USER: "u@x.id" })).toMatchObject({ host: "h", port: 465, secure: true, from: "Ngomten <u@x.id>" });
    expect(mailConfig({ SMTP_HOST: "h", SMTP_PORT: "587", SMTP_USER: "u@x.id" })?.secure).toBe(false);
    expect(appUrl("/akun", "http://localhost:3000", { PUBLIC_APP_URL: "https://app.example.com/" })).toBe("https://app.example.com/akun");
    setMailTransport({ async send() { throw new Error("535 auth failed for s3cret-pass"); } });
    const result = await sendMail(composeMail({ to: "a@x.id", subject: "S", title: "T", paragraphs: ["p"] }), SMTP_ENV);
    setMailTransport({ async send(_config, message) { sent.push(message); } });
    expect(result.ok).toBe(false);
    expect((result as any).error).not.toContain("s3cret-pass");
    const mail = composeMail({ to: "a@x.id", subject: "S", title: "<b>Halo</b>", paragraphs: ["a & b"], button: { label: "Buka", url: "https://x.id/a?b=1&c=2" } });
    expect(mail.html).toContain("&lt;b&gt;Halo&lt;/b&gt;");
    expect(mail.html).toContain("a &amp; b");
    expect(mail.text).toContain("Buka: https://x.id/a?b=1&c=2");
  });
});

const rina = { id: "usr_rina", username: "rina", name: "Rina", email: "rina@media.id", role: "editor", sessionVersion: 3 };

describe("signing in", () => {
  beforeEach(() => {
    rows = { users: [], twoFactor: [], loginEvents: [] };
    fake.writes.length = 0;
  });

  test("without two-step: the session is set, the sign-in recorded, and a device cookie given", async () => {
    rows.users = [{ ...rina, passwordHash: await Bun.password.hash("password-rina-123"), mustChangePassword: false, twoFactorSince: null }];
    const { POST } = await import("../apps/web/src/routes/api/auth/login/+server");
    const { cookies, set } = cookieJar();
    const response = await POST({ request: post("/api/auth/login", { username: "rina", password: "password-rina-123" }), cookies, url: new URL("http://localhost/api/auth/login"), getClientAddress: () => "198.18.0.7" } as any);
    expect(await response.json()).toMatchObject({ success: true, next: null });
    expect(set.ngomten_session).toBeTruthy();
    expect(set.ngomten_device).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    expect(writesTo(fake.schema.loginEvents, "insert")[0].data).toMatchObject({ userId: "usr_rina", method: "password", ip: "198.18.0.7", userAgent: expect.stringContaining("Chrome") });
  });

  test("a temporary password goes to Amankan akun first", async () => {
    rows.users = [{ ...rina, passwordHash: await Bun.password.hash("sementara-123456"), mustChangePassword: true, twoFactorSince: null }];
    const { POST } = await import("../apps/web/src/routes/api/auth/login/+server");
    const response = await POST({ request: post("/api/auth/login", { username: "rina", password: "sementara-123456" }), cookies: cookieJar().cookies, url: new URL("http://localhost/api/auth/login"), getClientAddress: () => "198.18.0.8" } as any);
    expect(await response.json()).toMatchObject({ success: true, next: "/amankan-akun" });
  });

  test("with two-step: no session until the code; a wrong code is refused; the code signs in once", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    rows.users = [{ ...rina, passwordHash: await Bun.password.hash("password-rina-123"), mustChangePassword: false, twoFactorSince: new Date() }];
    rows.twoFactor = [{ userId: "usr_rina", secret: encryptTotpSecret(secret), enabledAt: new Date(), recoveryCodes: [hashRecoveryCode("abcde-fghjk")], lastStep: 0 }];
    const login = (await import("../apps/web/src/routes/api/auth/login/+server")).POST;
    const code = (await import("../apps/web/src/routes/api/auth/two-factor/+server")).POST;
    const { cookies, set, jar } = cookieJar();
    const url = new URL("http://localhost/api/auth/login");
    const first = await login({ request: post("/api/auth/login", { username: "rina", password: "password-rina-123" }), cookies, url, getClientAddress: () => "198.18.0.9" } as any);
    expect(await first.json()).toEqual({ success: true, twoFactor: true });
    expect(set.ngomten_session).toBeUndefined();
    expect(jar.get(PENDING_COOKIE)).toBeTruthy();

    const wrong = await code({ request: post("/api/auth/two-factor", { code: "000000" }), cookies, url, getClientAddress: () => "198.18.0.9" } as any);
    expect(wrong.status).toBe(401);
    expect(set.ngomten_session).toBeUndefined();

    const right = await code({ request: post("/api/auth/two-factor", { code: totpCode(secret, totpStep()) }), cookies, url, getClientAddress: () => "198.18.0.9" } as any);
    expect(await right.json()).toMatchObject({ success: true, recovery: false });
    expect(set.ngomten_session).toBeTruthy();
    expect(jar.get(PENDING_COOKIE)).toBeUndefined();
    expect(writesTo(fake.schema.userTwoFactor, "update")[0].data).toMatchObject({ lastStep: totpStep() });
    expect(writesTo(fake.schema.loginEvents, "insert")[0].data).toMatchObject({ method: "two_factor" });
  });

  test("a recovery code works once (it is removed from the stored list)", async () => {
    rows.users = [{ ...rina, mustChangePassword: false, twoFactorSince: new Date() }];
    rows.twoFactor = [{ userId: "usr_rina", secret: encryptTotpSecret("JBSWY3DPEHPK3PXP"), enabledAt: new Date(), recoveryCodes: [hashRecoveryCode("abcde-fghjk"), hashRecoveryCode("mnpqr-stuvw")], lastStep: 0 }];
    const code = (await import("../apps/web/src/routes/api/auth/two-factor/+server")).POST;
    const pending = signValue({ uid: "usr_rina", sv: 3, exp: Math.floor(Date.now() / 1000) + 60 });
    const { cookies, set } = cookieJar({ [PENDING_COOKIE]: pending });
    const response = await code({ request: post("/api/auth/two-factor", { code: "ABCDE FGHJK" }), cookies, url: new URL("http://localhost/x"), getClientAddress: () => "198.18.0.10" } as any);
    expect(await response.json()).toMatchObject({ success: true, recovery: true });
    expect(set.ngomten_session).toBeTruthy();
    expect(writesTo(fake.schema.userTwoFactor, "update")[0].data).toMatchObject({ recoveryCodes: [hashRecoveryCode("mnpqr-stuvw")] });
  });

  test("the code step ends when the password changed in between (session version moved on)", async () => {
    rows.users = [{ ...rina, sessionVersion: 4, mustChangePassword: false, twoFactorSince: new Date() }];
    const code = (await import("../apps/web/src/routes/api/auth/two-factor/+server")).POST;
    const pending = signValue({ uid: "usr_rina", sv: 3, exp: Math.floor(Date.now() / 1000) + 60 });
    const response = await code({ request: post("/api/auth/two-factor", { code: "123456" }), cookies: cookieJar({ [PENDING_COOKIE]: pending }).cookies, url: new URL("http://localhost/x"), getClientAddress: () => "198.18.0.11" } as any);
    expect(response.status).toBe(401);
    expect((await response.json()).expired).toBe(true);
  });

  test("Keluar signs out by POST only; an old GET link does nothing", async () => {
    const { GET, POST } = await import("../apps/web/src/routes/api/auth/logout/+server");
    const viaGet = cookieJar({ ngomten_session: "x" });
    await GET({ cookies: viaGet.cookies, request: new Request("http://localhost/api/auth/logout") } as any).catch((error: any) => expect(error.status).toBe(303));
    expect(viaGet.jar.get("ngomten_session")).toBe("x");
    const viaPost = cookieJar({ ngomten_session: "x" });
    await POST({ cookies: viaPost.cookies, request: post("/api/auth/logout", {}) } as any);
    expect(viaPost.jar.get("ngomten_session")).toBeUndefined();
  });
});

describe("accounts that must do something first", () => {
  async function request(pathname: string, user: Record<string, unknown>) {
    rows.users = [user];
    const { handle } = await import("../apps/web/src/hooks.server");
    const { cookies } = cookieJar({ ngomten_session: createSessionToken(user as any) });
    const event: any = { url: new URL(pathname, "http://localhost"), cookies, locals: {}, request: new Request(`http://localhost${pathname}`) };
    try {
      const response = await handle({ event, resolve: async () => new Response("ok") });
      return { status: response.status, body: await response.clone().json().catch(() => null) };
    } catch (error: any) {
      return { status: error.status, location: error.location };
    }
  }

  test("a temporary password: pages go to /amankan-akun, APIs answer 403, the account APIs stay open", async () => {
    const user = { ...rina, mustChangePassword: true };
    expect(await request("/dashboard", user)).toMatchObject({ status: 303, location: "/amankan-akun" });
    expect(await request("/api/content", user)).toMatchObject({ status: 403, body: { error: "AccountSetupRequired" } });
    expect((await request("/api/account/password", user)).status).toBe(200);
    expect((await request("/amankan-akun", user)).status).toBe(200);
  });

  test("the App Admin rule: an App Admin without two-step is sent to set it up; with it, not", async () => {
    await saveAuthSecuritySettings({ requireTwoFactorForAdmins: true });
    try {
      const admin = { id: "usr_admin", username: "admin", name: "Admin", email: "admin@x.id", role: "admin", sessionVersion: 1 };
      expect(await request("/settings", { ...admin, twoFactorSince: null })).toMatchObject({ status: 303, location: "/amankan-akun" });
      expect((await request("/settings", { ...admin, twoFactorSince: new Date() })).location).not.toBe("/amankan-akun");
      // Not for other roles.
      expect((await request("/dashboard", { ...rina, twoFactorSince: null })).location).not.toBe("/amankan-akun");
    } finally {
      await saveAuthSecuritySettings({ requireTwoFactorForAdmins: false });
    }
  });
});

describe("email links", () => {
  beforeEach(() => {
    rows = { users: [], authTokens: [], members: [], invites: [], workspaces: [{ id: "ws_1", name: "Kabar Kota" }] };
    fake.writes.length = 0;
    sent.length = 0;
  });

  test("Lupa password: 503 without email; with email the same answer whether or not the account exists", async () => {
    const { POST } = await import("../apps/web/src/routes/api/auth/forgot/+server");
    const call = (account: string, ip: string) => POST({ request: post("/api/auth/forgot", { account }), url: new URL("http://localhost/api/auth/forgot"), getClientAddress: () => ip } as any);
    withMail(false);
    expect((await call("rina", "198.18.1.1")).status).toBe(503);
    withMail(true);
    try {
      const missing = await (await call("tidak-ada", "198.18.1.2")).json();
      expect(sent).toHaveLength(0);
      rows.users = [rina];
      const found = await (await call("rina", "198.18.1.3")).json();
      expect(found).toEqual(missing);
      expect(sent).toHaveLength(1);
      expect(sent[0].to).toBe("rina@media.id");
      expect(sent[0].text).toMatch(/http:\/\/localhost\/atur-password\/[A-Za-z0-9_-]{40,}/);
      const token = writesTo(fake.schema.authTokens, "insert")[0].data as any;
      expect(token).toMatchObject({ userId: "usr_rina", purpose: "reset" });
      expect(token.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(sent[0].text).not.toContain(token.tokenHash);
    } finally {
      withMail(false);
    }
  });

  test("new members: a temporary password must be changed; with email they get a Buat password link instead", async () => {
    const admin = { userId: "usr_admin", appAdmin: false };
    const plain = await addMemberByEmail("ws_1", { email: "baru@media.id", name: "Baru", role: "creator" }, admin);
    expect((plain as any).temporaryPassword).toHaveLength(16);
    expect(writesTo(fake.schema.users, "insert")[0].data).toMatchObject({ mustChangePassword: true });

    fake.writes.length = 0;
    withMail(true);
    try {
      const mailed = await addMemberByEmail("ws_1", { email: "lain@media.id", name: "Lain", role: "admin" }, admin, { origin: "https://app.test" });
      expect(mailed).toMatchObject({ status: 201, created: true, emailed: true });
      expect((mailed as any).temporaryPassword).toBeUndefined();
      expect(writesTo(fake.schema.users, "insert")[0].data).toMatchObject({ mustChangePassword: false });
      expect(writesTo(fake.schema.authTokens, "insert")[0].data).toMatchObject({ purpose: "invite" });
      expect(sent.at(-1)?.to).toBe("lain@media.id");
      expect(sent.at(-1)?.text).toContain("Kabar Kota");
      expect(sent.at(-1)?.text).toMatch(/https:\/\/app\.test\/atur-password\//);
    } finally {
      withMail(false);
    }
  });

  test("an admin's password reset is a temporary password", async () => {
    await resetPassword("usr_rina");
    expect(writesTo(fake.schema.users, "update")[0].data).toMatchObject({ mustChangePassword: true });
  });
});
