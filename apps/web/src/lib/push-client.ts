/**
 * Browser side of push notifications (the Notifikasi page): support, permission and the
 * PushSubscription of this browser. Permission is only asked after a tap.
 */
import { isIos, isStandalone, registerServiceWorker } from "$lib/pwa";

/** "ios-install": iPhone/iPad Safari, where web push needs the app on the home screen (iOS 16.4+). */
export type PushSupport = "supported" | "ios-install" | "unsupported";

export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  const capable = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (capable && (!isIos() || isStandalone())) return "supported";
  return isIos() && !isStandalone() ? "ios-install" : "unsupported";
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  return (await navigator.serviceWorker.getRegistration("/")) ?? (await registerServiceWorker());
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await registration();
  return reg ? reg.pushManager.getSubscription() : null;
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "=");
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index++) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => {
  if (!a || a.byteLength !== b.length) return false;
  const view = new Uint8Array(a);
  return view.every((value, index) => value === b[index]);
};

/** Subscribes this browser with the server's key (a subscription made with an old key is replaced). */
export async function subscribe(publicKey: string): Promise<PushSubscription> {
  const reg = await registration();
  if (!reg) throw new Error("Service worker tidak bisa dipasang di browser ini.");
  await navigator.serviceWorker.ready;
  const key = keyBytes(publicKey);
  const existing = await reg.pushManager.getSubscription();
  if (existing && sameKey(existing.options?.applicationServerKey, key)) return existing;
  if (existing) await existing.unsubscribe().catch(() => false);
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

/** sha256 hex of the endpoint: how the page finds this browser among the account's devices. */
export async function endpointHash(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
