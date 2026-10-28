/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

/**
 * Mokusocial's service worker: push notifications and nothing else. It has no fetch handler and
 * caches nothing, so pages, scripts and API answers always come from the network (an old build is
 * never served after a deploy). It exists for the installable app (share target) and Web Push.
 * Registered once by the root layout ($lib/pwa).
 */
const sw = self as unknown as ServiceWorkerGlobalScope;

interface PushData { title?: string; body?: string; url?: string; tag?: string; workspaceId?: string }

sw.addEventListener("install", () => { void sw.skipWaiting(); });

sw.addEventListener("activate", (event) => {
  // Nothing is cached here; clear whatever an earlier worker may have left.
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key)))).then(() => sw.clients.claim()));
});

sw.addEventListener("push", (event) => {
  let data: PushData = {};
  try { data = (event.data?.json() as PushData) || {}; } catch { data = { body: event.data?.text() || "" }; }
  const options: NotificationOptions & { renotify?: boolean } = {
    body: data.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
    data: { url: data.url || "/dashboard", workspaceId: data.workspaceId || null },
  };
  event.waitUntil(sw.registration.showNotification(data.title || "Mokusocial", options));
});

sw.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { url, workspaceId } = (event.notification.data || {}) as { url?: string; workspaceId?: string | null };
  const target = new URL(url && url.startsWith("/") ? url : "/dashboard", sw.location.origin).href;
  event.waitUntil((async () => {
    // A member of several workspaces lands in the right one (another workspace's content is "not found").
    if (workspaceId) {
      await fetch("/api/workspaces/active", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workspaceId }),
        // Opening a window is only allowed shortly after the tap.
        signal: AbortSignal.timeout(3000),
      }).catch(() => null);
    }
    const windows = await sw.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = windows.find((client) => new URL(client.url).origin === sw.location.origin);
    if (open) {
      // navigate() works for pages this worker controls; otherwise a new window opens.
      const navigated = await open.navigate(target).catch(() => null);
      if (navigated) { await navigated.focus().catch(() => null); return; }
    }
    await sw.clients.openWindow(target);
  })());
});

// The browser renewed the subscription (keys changed): hand the new one to the server.
sw.addEventListener("pushsubscriptionchange", (event) => {
  const change = event as Event & { oldSubscription?: PushSubscription | null; newSubscription?: PushSubscription | null; waitUntil(promise: Promise<unknown>): void };
  change.waitUntil((async () => {
    const key = change.oldSubscription?.options?.applicationServerKey;
    const next = change.newSubscription ?? (key ? await sw.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).catch(() => null) : null);
    if (!next) return;
    await fetch("/api/push", {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      // The old row's choices carry over to the new one.
      body: JSON.stringify({ subscription: next.toJSON(), replaces: change.oldSubscription?.endpoint ?? null }),
    }).catch(() => null);
  })());
});
