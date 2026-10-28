/**
 * The installable app (static/manifest.webmanifest) and its service worker (src/service-worker.ts),
 * which only receives pushes and opens notifications: it caches nothing, so a deploy is never
 * hidden behind an old copy of the app.
 */
import { dev } from "$app/environment";
import { writable } from "svelte/store";

/** Chrome's install prompt, kept for an "Instal aplikasi" button (null: not offered here). */
export interface InstallPromptEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }
export const installPrompt = writable<InstallPromptEvent | null>(null);

let started = false;

/** Once per page load, from the root layout. */
export function startPwa(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("beforeinstallprompt", (event) => installPrompt.set(event as InstallPromptEvent));
  window.addEventListener("appinstalled", () => installPrompt.set(null));
  void registerServiceWorker();
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.register("/service-worker.js", { scope: "/", type: dev ? "module" : "classic", updateViaCache: "none" });
  } catch (error) {
    if (dev) console.warn("[pwa] service worker not registered:", error);
    return null;
  }
}

export const isIos = () => typeof navigator !== "undefined" && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1));

/** Opened from the home screen / as an installed app rather than in a browser tab. */
export const isStandalone = () => typeof window !== "undefined"
  && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
