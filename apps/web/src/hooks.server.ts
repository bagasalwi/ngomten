import { redirect, json, type Handle, type ServerInit } from "@sveltejs/kit";
import { verifySessionToken, rehydrateUser, isHttpsRequest, sessionSecret, SESSION_COOKIE_NAME, type AuthUser } from "$lib/server/auth";
import { NO_WORKSPACE_PATH, WORKSPACE_COOKIE, isAppAdmin, resolveWorkspace } from "$lib/server/workspace";

// adapter-node stops taking requests on SIGTERM and emits "sveltekit:shutdown" once the last one
// has ended; the database pool and timers would keep the process alive until systemd kills it
// (TimeoutStopSec), so a deploy waited 10 s with the site down. Exit as soon as it is safe.
const shutdownFlag = Symbol.for("mokusocial.web.shutdown");
if (!(globalThis as any)[shutdownFlag]) {
  (globalThis as any)[shutdownFlag] = true;
  process.on("sveltekit:shutdown" as any, () => process.exit(0));
}

/** Startup: without SESSION_SECRET nobody could sign in (and a built-in key would be forgeable). */
export const init: ServerInit = () => {
  sessionSecret();
};

/** Paths a signed-in user without any workspace may still open (their invites included). */
function allowedWithoutWorkspace(pathname: string, appAdmin: boolean): boolean {
  if (pathname === NO_WORKSPACE_PATH || pathname.startsWith("/api/auth/") || pathname === "/api/invites" || pathname.startsWith("/api/invites/")) return true;
  // The App Admin creates the first workspace and its members.
  return appAdmin && ["/workspaces", "/users", "/settings", "/jobs", "/template-bank", "/api/workspaces", "/api/users", "/api/settings", "/api/jobs", "/api/template-bank"]
    .some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export const handle: Handle = async ({ event, resolve }) => {
  const token = event.cookies.get(SESSION_COOKIE_NAME);
  const sessionUser: AuthUser | null = token ? verifySessionToken(token) : null;
  const user: AuthUser | null = sessionUser ? await rehydrateUser(sessionUser).catch(() => null) : null;

  event.locals.user = user;
  event.locals.workspace = null;
  event.locals.membership = null;
  event.locals.workspaces = [];

  const pathname = event.url.pathname;

  // Whitelist public endpoints:
  // - /login
  // - /api/auth/*
  // - /api/storage/* (crucial for Playwright/FFmpeg renderer and social platform crawler access)
  // - static assets (logos, images, favicon)
  const isPublicRoute =
    pathname === "/login" ||
    // The landing page and its waitlist form (signed-in visitors go on to the dashboard).
    pathname === "/" ||
    pathname === "/api/waitlist" ||
    pathname.startsWith("/api/auth/") ||
    pathname.startsWith("/api/storage/") ||
    // Render nodes (the Mokusocial render app) sign in with their own token, not a session.
    pathname.startsWith("/api/render-nodes/node/") ||
    // Public link-in-bio pages of workspaces that switched theirs on.
    pathname.startsWith("/b/") ||
    pathname.startsWith("/logos/") ||
    // Font files for sandboxed previews: requested without cookies (opaque origin).
    pathname.startsWith("/fonts-cors/") ||
    pathname.startsWith("/favicon") ||
    pathname.endsWith(".png") ||
    pathname.endsWith(".jpg") ||
    pathname.endsWith(".svg") ||
    pathname.endsWith(".mp4");

  if (!user && !isPublicRoute) {
    if (pathname.startsWith("/api/")) {
      return json({ error: "Unauthorized", message: "Silakan login terlebih dahulu" }, { status: 401 });
    }
    const redirectTo = encodeURIComponent(pathname + event.url.search);
    throw redirect(303, `/login?redirect=${redirectTo}`);
  }

  // If user is already authenticated and visits /login, redirect to /
  if (user && pathname === "/login") {
    throw redirect(303, "/");
  }

  if (user && !isPublicRoute) {
    // Active workspace: the cookie's when this user may enter it, else their first one.
    const requested = event.cookies.get(WORKSPACE_COOKIE);
    const resolved = await resolveWorkspace(user, requested);
    event.locals.workspace = resolved.workspace;
    event.locals.membership = resolved.membership;
    event.locals.workspaces = resolved.workspaces;
    if (resolved.workspace && requested !== resolved.workspace.id) {
      event.cookies.set(WORKSPACE_COOKIE, resolved.workspace.id, {
        path: "/", httpOnly: true, sameSite: "lax", secure: isHttpsRequest(event.request, event.url), maxAge: 60 * 60 * 24 * 365,
      });
    } else if (!resolved.workspace && requested) {
      event.cookies.delete(WORKSPACE_COOKIE, { path: "/" });
    }

    if (!resolved.workspace && !allowedWithoutWorkspace(pathname, isAppAdmin(user))) {
      if (pathname.startsWith("/api/")) {
        return json({ error: "NoWorkspace", message: "Akun Anda belum tergabung di workspace mana pun. Hubungi admin." }, { status: 403 });
      }
      throw redirect(303, isAppAdmin(user) ? "/workspaces" : NO_WORKSPACE_PATH);
    }
  }

  return resolve(event);
};
