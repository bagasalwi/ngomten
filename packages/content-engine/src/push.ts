/**
 * Push notifications for the web app and the worker: `notifyPush(event)` is fire and forget.
 * Import from "@mokusocial/content-engine/src/push".
 */
import { deliverPushEvent, pushConfig, type DeliveryReport, type PushEvent, type PushStore } from "./push/notify";
import { databasePushStore } from "./push/store";

export * from "./push/notify";
export * from "./push/store";
export { generateVapidKeys, sendWebPush, type PushSubscriptionKeys, type VapidKeys, type WebPushResult } from "./push/web-push";

/** Whether push notifications are set up on this server (VAPID keys present and valid). */
export const pushEnabled = (env: Record<string, string | undefined> = process.env) => pushConfig(env) !== null;

/**
 * Sends the event in the background: returns at once, never throws, never waits for the push
 * services (each request times out after 5 s). The promise is only for tests and the test button.
 */
export function notifyPush(event: PushEvent | null | undefined, options: { store?: PushStore; env?: Record<string, string | undefined> } = {}): Promise<DeliveryReport> {
  const empty: DeliveryReport = { sent: 0, removed: 0, failed: 0 };
  try {
    const vapid = event ? pushConfig(options.env) : null;
    if (!event || !vapid) return Promise.resolve(empty);
    return deliverPushEvent(event, { store: options.store ?? databasePushStore, vapid }).catch(() => empty);
  } catch (error) {
    console.warn("[Push] Not sent:", error instanceof Error ? error.message : error);
    return Promise.resolve(empty);
  }
}
