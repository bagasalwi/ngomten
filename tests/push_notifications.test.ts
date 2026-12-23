import { describe, expect, test } from "bun:test";
import { createECDH } from "node:crypto";
import { useFakeDb } from "./helpers/fake-db";

/** Push notifications: who gets which event, what it says, dead subscriptions, storage. */

let stored: any[] = [];
let members: any[] = [];
let users: any[] = [];
const fake = useFakeDb((table) => table === fake.schema.pushSubscriptions ? stored : table === fake.schema.workspaceMembers ? members : table === fake.schema.users ? users : []);

const push = await import("../packages/content-engine/src/push");
const {
  accountNeedsLoginEvent, contentProcessedEvent, deliverPushEvent, deviceLabel, normalizePushPreferences, notifyPush, parsePushSubscription,
  publicationEvent, pushConfig, pushPayload, recipientsFor, renderEvent, savePushSubscription, databasePushStore, generateVapidKeys,
} = push;

const vapid = { ...generateVapidKeys(), subject: "mailto:admin@example.invalid" };
const env = { VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: vapid.subject };

function browserKey() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return ecdh.getPublicKey("base64url");
}
const AUTH = Buffer.from("0123456789abcdef").toString("base64url");

/** An in-memory PushStore: members per workspace, admins, subscriptions; records what happened. */
function memoryStore(options: { members?: Record<string, string>; subscriptions?: any[]; failOn?: "subscriptionsOf" } = {}) {
  const roles = options.members ?? {};
  const log = { delivered: [] as string[], removed: [] as string[] };
  let subscriptions = [...(options.subscriptions ?? [])];
  const store = {
    async workspaceUsers(_workspaceId: string, ids: string[]) { return ids.filter((id) => id in roles); },
    async workspaceAdmins() { return Object.entries(roles).filter(([, role]) => role === "admin").map(([id]) => id); },
    async subscriptionsOf(ids: string[]) {
      if (options.failOn === "subscriptionsOf") throw new Error("database is down");
      return subscriptions.filter((subscription) => ids.includes(subscription.userId));
    },
    async markDelivered(id: string) { log.delivered.push(id); },
    async remove(id: string) { log.removed.push(id); subscriptions = subscriptions.filter((subscription) => subscription.id !== id); },
  };
  return { store, log };
}
const sub = (id: string, userId: string, preferences: unknown = null) => ({ id, userId, endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, p256dh: browserKey(), auth: AUTH, preferences });
const content = { id: "cnt_1", title: "Michael Shannon kembali jadi Zod", workspaceId: "ws_a", createdBy: "usr_creator" };

describe("preferences", () => {
  test("every type on unless the device turned it off; stored JSON strings are read too", () => {
    expect(normalizePushPreferences(null)).toEqual({ content: true, render: true, publication: true, account: true, security: true });
    expect(normalizePushPreferences({ render: false, extra: true })).toEqual({ content: true, render: false, publication: true, account: true, security: true });
    expect(normalizePushPreferences('{"account":false}').account).toBe(false);
    expect(normalizePushPreferences({ content: "no" }).content).toBe(true);
  });

  test("the feature is off without VAPID keys and with broken ones", () => {
    expect(pushConfig({})).toBeNull();
    expect(pushConfig({ ...env, VAPID_SUBJECT: "" })).toBeNull();
    expect(pushConfig({ ...env, VAPID_PRIVATE_KEY: generateVapidKeys().privateKey })).toBeNull();
    expect(pushConfig(env)).toEqual(vapid);
  });
});

describe("events", () => {
  test("Konten siap: the content's title, its page, for its creator", () => {
    const event = contentProcessedEvent({ ...content, contentStatus: "editing" });
    expect(event).toMatchObject({ type: "content", workspaceId: "ws_a", userIds: ["usr_creator"], urgency: "normal" });
    expect(event.message).toEqual({ title: content.title, body: "Konten siap. Cek desain dan caption-nya.", url: "/content/cnt_1", tag: "content-cnt_1" });
    expect(contentProcessedEvent({ ...content, contentStatus: "caption_failed" }).message.body).toContain("caption belum dibuat");
    expect(contentProcessedEvent(content, "Video tidak bisa di-download.")).toMatchObject({ urgency: "high", message: { body: "Konten gagal diproses. Video tidak bisa di-download." } });
    // A content still titled with its link (an article before Bedah) is not shown as a URL.
    expect(contentProcessedEvent({ ...content, title: "https://variety.com/2026/film/news/zod" }).message.title).toBe("Konten baru");
  });

  test("Render selesai / gagal open the content on that output, for whoever asked and the creator", () => {
    const done = renderEvent({ content, output: { id: "out_9", name: "Classic White Reel", type: "video" }, requestedBy: "usr_editor", ok: true });
    expect(done.userIds).toEqual(["usr_editor", "usr_creator"]);
    expect(done.message.url).toBe("/content/cnt_1?output=out_9");
    expect(done.message.body).toBe("Render selesai · Classic White Reel. Siap di-download atau dipublikasikan.");
    const failed = renderEvent({ content, output: { id: "out_9", type: "carousel" }, ok: false });
    expect(failed.message.body).toBe("Render gagal · Carousel. Buka editor untuk mencoba lagi.");
    expect(failed.urgency).toBe("high");
  });

  test("Post tayang / gagal / perlu dicek, and Akun perlu login ulang for the admins", () => {
    const base = { publicationId: "pub_1", workspaceId: "ws_a", platform: "instagram", username: "mokultur", contentTitle: content.title, postCreatedBy: "usr_poster", contentCreatedBy: "usr_creator" };
    expect(publicationEvent({ ...base, ok: true }).message).toMatchObject({ title: content.title, body: "Post tayang di Instagram @mokultur.", url: "/posts", tag: "post-pub_1" });
    expect(publicationEvent({ ...base, ok: true }).userIds).toEqual(["usr_poster", "usr_creator"]);
    expect(publicationEvent({ ...base, platform: "tiktok", ok: false, error: "Video terlalu pendek." }).message.body).toBe("Post gagal di TikTok @mokultur. Video terlalu pendek.");
    expect(publicationEvent({ ...base, ok: false, needsCheck: true, error: "Cek profil." }).message.body).toStartWith("Post perlu dicek di Instagram");
    expect(publicationEvent({ ...base, contentTitle: null, story: true, ok: true }).message).toMatchObject({ title: "Story Instagram", body: "Story tayang di Instagram @mokultur." });
    // A Facebook Page has a name, not a username.
    expect(publicationEvent({ ...base, platform: "facebook", username: "Ngobrolin Kultur", ok: true }).message.body).toBe("Post tayang di Facebook Ngobrolin Kultur.");
    const account = accountNeedsLoginEvent({ id: "sa_1", workspaceId: "ws_a", platform: "instagram", username: "@mokultur" });
    expect(account).toMatchObject({ type: "account", userIds: [], workspaceAdmins: true, message: { title: "Akun perlu login ulang", url: "/publishing", tag: "account-sa_1" } });
    expect(account.message.body).toStartWith("Instagram @mokultur: sesinya berakhir.");
  });

  test("the payload is short JSON with a same-site link and the workspace to switch to", () => {
    const payload = JSON.parse(pushPayload({ title: "x".repeat(200), body: "y ".repeat(300), url: "//evil.example/x", tag: "t", workspaceId: "ws_a" }));
    expect(payload.title.length).toBeLessThanOrEqual(80);
    expect(payload.body.length).toBeLessThanOrEqual(180);
    expect(payload.url).toBe("/dashboard");
    expect(payload.workspaceId).toBe("ws_a");
    expect(JSON.parse(pushPayload({ title: "", body: "b", url: "/content/1?output=2", tag: "t" }))).toEqual({ title: "Ngomten", body: "b", url: "/content/1?output=2", tag: "t" });
  });
});

describe("recipients", () => {
  test("the creator first, each person once, only people still in the workspace", async () => {
    const { store } = memoryStore({ members: { usr_creator: "creator", usr_editor: "creator" } });
    const event = renderEvent({ content, output: { id: "out_1" }, requestedBy: "usr_editor", ok: true });
    expect(await recipientsFor(event, store)).toEqual(["usr_editor", "usr_creator"]);
    expect(await recipientsFor(contentProcessedEvent({ ...content, createdBy: "usr_gone" }), store)).toEqual([]);
    expect(await recipientsFor(contentProcessedEvent({ ...content, createdBy: null }), store)).toEqual([]);
  });

  test("account events go to the workspace's admins, not to creators", async () => {
    const { store } = memoryStore({ members: { usr_admin: "admin", usr_creator: "creator", usr_admin2: "admin" } });
    expect(await recipientsFor(accountNeedsLoginEvent({ id: "sa_1", workspaceId: "ws_a", platform: "tiktok" }), store)).toEqual(["usr_admin", "usr_admin2"]);
  });
});

describe("delivery", () => {
  const ok = async () => ({ ok: true, status: 201, gone: false });

  test("only devices that want the type; creator's devices first; delivered ones are marked", async () => {
    const { store, log } = memoryStore({
      members: { usr_creator: "creator", usr_editor: "creator" },
      subscriptions: [sub("push_editor", "usr_editor"), sub("push_creator", "usr_creator"), sub("push_quiet", "usr_creator", { render: false }), sub("push_other", "usr_stranger")],
    });
    const sent: string[] = [];
    const payloads: string[] = [];
    const report = await deliverPushEvent(renderEvent({ content, output: { id: "out_1" }, requestedBy: "usr_editor", ok: true }), {
      store, vapid, send: async (subscription, payload) => { sent.push(subscription.endpoint.split("/").at(-1)!); payloads.push(payload); return ok(); },
    });
    expect(report).toEqual({ sent: 2, removed: 0, failed: 0 });
    expect(sent).toEqual(["push_editor", "push_creator"]);
    expect(log.delivered.sort()).toEqual(["push_creator", "push_editor"]);
    expect(JSON.parse(payloads[0])).toMatchObject({ url: "/content/cnt_1?output=out_1", workspaceId: "ws_a" });
  });

  test("404/410 subscriptions are deleted; other failures are logged and kept", async () => {
    const { store, log } = memoryStore({ members: { usr_creator: "creator" }, subscriptions: [sub("push_gone", "usr_creator"), sub("push_missing", "usr_creator"), sub("push_busy", "usr_creator"), sub("push_fine", "usr_creator")] });
    const answers: Record<string, any> = {
      push_gone: { ok: false, status: 410, gone: true }, push_missing: { ok: false, status: 404, gone: true },
      push_busy: { ok: false, status: 503, gone: false, error: "busy" }, push_fine: { ok: true, status: 201, gone: false },
    };
    const logged: string[] = [];
    const report = await deliverPushEvent(contentProcessedEvent(content), { store, vapid, log: (line) => logged.push(line), send: async (subscription) => answers[subscription.endpoint.split("/").at(-1)!] });
    expect(report).toEqual({ sent: 1, removed: 2, failed: 1 });
    expect(log.removed.sort()).toEqual(["push_gone", "push_missing"]);
    expect(logged.join("\n")).toContain("push_busy failed (503): busy");
  });

  test("never throws: a sender that throws, a database that fails", async () => {
    const throwing = memoryStore({ members: { usr_creator: "creator" }, subscriptions: [sub("push_1", "usr_creator")] });
    const report = await deliverPushEvent(contentProcessedEvent(content), { store: throwing.store, vapid, log: () => {}, send: async () => { throw new Error("boom"); } });
    expect(report).toEqual({ sent: 0, removed: 0, failed: 1 });
    const broken = memoryStore({ members: { usr_creator: "creator" }, failOn: "subscriptionsOf" });
    const logged: string[] = [];
    expect(await deliverPushEvent(contentProcessedEvent(content), { store: broken.store, vapid, log: (line) => logged.push(line) })).toEqual({ sent: 0, removed: 0, failed: 0 });
    expect(logged[0]).toContain("database is down");
  });

  test("notifyPush does nothing at all while the feature is off", async () => {
    let touched = false;
    const store = { ...memoryStore().store, async workspaceUsers() { touched = true; return []; } };
    expect(await notifyPush(contentProcessedEvent(content), { store, env: {} })).toEqual({ sent: 0, removed: 0, failed: 0 });
    expect(await notifyPush(null, { store, env })).toEqual({ sent: 0, removed: 0, failed: 0 });
    expect(touched).toBe(false);
    await notifyPush(contentProcessedEvent(content), { store, env });
    expect(touched).toBe(true);
  });
});

describe("subscription storage", () => {
  const key = browserKey();
  const input = (endpoint: string, p256dh = key, auth = AUTH) => ({ endpoint, expirationTime: null, keys: { p256dh, auth } });

  test("only real push services, https, with a browser's keys", () => {
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/abc:APA91b",
      "https://updates.push.services.mozilla.com/wpush/v2/gAAA",
      "https://web.push.apple.com/QGuQyavXutnMH",
      "https://wns2-par02p.notify.windows.com/w/?token=BQYAAA",
    ]) expect(parsePushSubscription(input(endpoint))?.endpoint).toBe(endpoint);
    expect(parsePushSubscription(input("http://fcm.googleapis.com/fcm/send/x"))).toBeNull();
    expect(parsePushSubscription(input("https://127.0.0.1/hook"))).toBeNull();
    expect(parsePushSubscription(input("https://fcm.googleapis.com.evil.example/x"))).toBeNull();
    expect(parsePushSubscription(input("https://localhost:3000/api/admin"))).toBeNull();
    expect(parsePushSubscription(input("https://fcm.googleapis.com/fcm/send/x", "AAAA"))).toBeNull();
    expect(parsePushSubscription(input("https://fcm.googleapis.com/fcm/send/x", key, "AAAA"))).toBeNull();
    expect(parsePushSubscription(null)).toBeNull();
  });

  test("a short device label from the user agent", () => {
    expect(deviceLabel("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36")).toBe("Chrome · Android");
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148")).toBe("Safari · iPhone");
    expect(deviceLabel("Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36")).toBe("Samsung Internet · Android");
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:131.0) Gecko/20100101 Firefox/131.0")).toBe("Firefox · Windows");
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Edg/130.0")).toBe("Edge · Windows");
    expect(deviceLabel(null)).toBe("Browser");
  });

  test("saving: one row per endpoint (hashed), owned by the account, with its label and choices", async () => {
    const subscription = parsePushSubscription(input("https://fcm.googleapis.com/fcm/send/dev-1"))!;
    const before = fake.writes.length;
    stored = [{ id: "push_1", userId: "usr_a", workspaceId: "ws_a", endpoint: subscription.endpoint, endpointHash: push.endpointHash(subscription.endpoint), p256dh: key, auth: AUTH, userAgent: "Chrome · Android", preferences: { render: false }, createdAt: new Date(), updatedAt: new Date(), lastSuccessAt: null }];
    const device = await savePushSubscription({ userId: "usr_a", workspaceId: "ws_a", subscription, userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile", preferences: { render: false } });
    const insert = fake.writes.slice(before).find((write) => write.kind === "insert")!;
    expect(insert.table).toBe(fake.schema.pushSubscriptions);
    expect(insert.data).toMatchObject({
      userId: "usr_a", workspaceId: "ws_a", endpoint: subscription.endpoint, endpointHash: push.endpointHash(subscription.endpoint),
      p256dh: key, auth: AUTH, userAgent: "Chrome · Android", preferences: { content: true, render: false, publication: true, account: true, security: true },
    });
    expect(String((insert.data as any).endpointHash)).toMatch(/^[0-9a-f]{64}$/);
    expect(device).toMatchObject({ id: "push_1", label: "Chrome · Android", preferences: { render: false, content: true } });
    expect("endpoint" in device).toBe(false);
  });

  test("the sender's store: members and App Admins may get it; admins are the admin members", async () => {
    members = [{ userId: "usr_member", workspaceId: "ws_a", role: "admin" }];
    users = [{ id: "usr_appadmin", role: "admin" }];
    expect((await databasePushStore.workspaceUsers("ws_a", ["usr_member", "usr_appadmin"])).sort()).toEqual(["usr_appadmin", "usr_member"]);
    expect(await databasePushStore.workspaceUsers("ws_a", [])).toEqual([]);
    expect(await databasePushStore.workspaceAdmins("ws_a")).toEqual(["usr_member"]);
    const before = fake.writes.length;
    await databasePushStore.remove("push_dead");
    expect(fake.writes.slice(before)).toMatchObject([{ kind: "delete", table: fake.schema.pushSubscriptions }]);
  });
});
