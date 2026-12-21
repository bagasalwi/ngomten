import { redirect, json, type Handle, type ServerInit } from "@sveltejs/kit";
import { verifySessionToken, rehydrateUser, isHttpsRequest, sessionSecret, SESSION_COOKIE_NAME, type AuthUser } from "$lib/server/auth";
import { twoFactorSetupRequired } from "$lib/server/two-factor";
import { NO_WORKSPACE_PATH, WORKSPACE_COOKIE, isAppAdmin, resolveWorkspace } from "$lib/server/workspace";
import { requiredScope, resolveApiToken } from "$lib/server/api-tokens";
import { db, schema } from "@ngomten/database";
import { eq } from "drizzle-orm";

// adapter-node stops taking requests on SIGTERM and emits "sveltekit:shutdown" once the last one
// has ended; the database pool and timers would keep the process alive until systemd kills it
// (TimeoutStopSec), so a deploy waited 10 s with the site down. Exit as soon as it is safe.
const shutdownFlag = Symbol.for("ngomten.web.shutdown");
if (!(globalThis as any)[shutdownFlag]) {
  (globalThis as any)[shutdownFlag] = true;
  process.on("sveltekit:shutdown" as any, () => process.exit(0));
}

/** Startup: without SESSION_SECRET nobody could sign in (and a built-in key would be forgeable). */
export const init: ServerInit = () => {
  sessionSecret();
};

/** Where an account that still has something to do (temporary password, required two-step) is sent first. */
const ACCOUNT_SETUP_PATH = "/amankan-akun";

/** Paths a signed-in user without any workspace may still open (their invites included). */
function allowedWithoutWorkspace(pathname: string, appAdmin: boolean): boolean {
  if (pathname === NO_WORKSPACE_PATH || pathname.startsWith("/api/auth/") || pathname === "/api/invites" || pathname.startsWith("/api/invites/")) return true;
  // Everyone's own account (Akun, Amankan akun) works without a workspace.
  if (pathname === "/akun" || pathname === ACCOUNT_SETUP_PATH || pathname.startsWith("/api/account/")) return true;
  // The App Admin creates the first workspace and its members.
  return appAdmin && ["/workspaces", "/users", "/settings", "/jobs", "/template-bank", "/api/workspaces", "/api/users", "/api/settings", "/api/jobs", "/api/template-bank"]
    .some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * Token API (0046): `Authorization: Bearer ngt_…` instead of a session. The token's workspace is
 * the active one, its owner the user, its scopes what it may do; cookies are ignored. Every
 * request that changes something is audited with the token's name.
 */
async function handleApiToken(event: Parameters<Handle>[0]["event"], resolve: Parameters<Handle>[0]["resolve"], bearer: string) {
  const deny = (status: number, error: string, message: string, extra: Record<string, unknown> = {}) => json({ error, message, ...extra }, { status });
  const pathname = event.url.pathname;
  if (!pathname.startsWith("/api/")) return deny(400, "TokenNotAllowed", "Token API hanya untuk /api/.");
  const token = await resolveApiToken(bearer);
  if (!token) return deny(401, "InvalidToken", "Token API tidak valid atau sudah dicabut.");
  const scope = requiredScope(event.request.method, pathname);
  if (!scope) return deny(403, "TokenNotAllowed", "Token API tidak bisa dipakai untuk endpoint ini.");
  if (!token.scopes.includes(scope)) return deny(403, "MissingScope", `Token "${token.name}" tidak punya izin ${scope}.`, { scope });
  const [owner] = await db.select({ id: schema.users.id, username: schema.users.username, name: schema.users.name, email: schema.users.email, role: schema.users.role, sessionVersion: schema.users.sessionVersion })
    .from(schema.users).where(eq(schema.users.id, token.userId)).limit(1);
  if (!owner) return deny(401, "InvalidToken", "Pemilik token tidak ada lagi.");
  const user: AuthUser = { id: owner.id, username: owner.username || owner.email.split("@")[0], name: owner.name, email: owner.email, role: owner.role, sessionVersion: owner.sessionVersion };
  const resolved = await resolveWorkspace(user, token.workspaceId);
  if (resolved.workspace?.id !== token.workspaceId) return deny(403, "NoWorkspace", "Pemilik token tidak lagi anggota workspace token ini.");
  event.locals.user = user;
  event.locals.workspace = resolved.workspace;
  event.locals.membership = resolved.membership;
  event.locals.workspaces = resolved.workspaces.filter((workspace) => workspace.id === token.workspaceId);
  event.locals.apiToken = { id: token.id, name: token.name, scopes: token.scopes };
  const response = await resolve(event);
  const method = event.request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    await db.insert(schema.auditLogs).values({
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, eventType: "api.request", entityType: "api_token", entityId: token.id, actorId: user.id,
      details: { method, path: pathname, status: response.status, tokenName: token.name, contentId: pathname.match(/^\/api\/content\/(cnt_[^/]+)/)?.[1] ?? null },
      createdAt: new Date(),
    }).catch((error) => console.warn("[api-token] request not audited:", error?.message || error));
  }
  return response;
}

/** What such an account may still open: that page, its APIs, signing out, and static files. */
function allowedDuringAccountSetup(pathname: string): boolean {
  return pathname === ACCOUNT_SETUP_PATH || pathname.startsWith("/api/account/") || pathname.startsWith("/api/auth/");
}

export const handle: Handle = async ({ event, resolve }) => {
  const authorization = event.request?.headers?.get("authorization") || "";
  if (/^Bearer\s+/i.test(authorization)) return handleApiToken(event, resolve, authorization.replace(/^Bearer\s+/i, "").trim());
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
    // Lupa password and the password links from email (reset, a new member's first password).
    pathname === "/lupa-password" ||
    pathname.startsWith("/atur-password/") ||
    // "/" only redirects: to the dashboard or the sign-in page.
    pathname === "/" ||
    // Health check for monitors and the updater (database + worker, nothing secret).
    pathname === "/healthz" ||
    pathname.startsWith("/api/auth/") ||
    pathname.startsWith("/api/storage/") ||
    // Post files for Meta's servers (official Instagram API), behind 2-hour signed links.
    pathname.startsWith("/api/social/media/") ||
    // Render nodes (the Ngomten render app) sign in with their own token, not a session.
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

  if (user && !isPublicRoute && (user.mustChangePassword || await twoFactorSetupRequired(user)) && !allowedDuringAccountSetup(pathname)) {
    if (pathname.startsWith("/api/")) {
      return json({ error: "AccountSetupRequired", message: "Amankan akun Anda dulu: buat password sendiri atau aktifkan verifikasi dua langkah." }, { status: 403 });
    }
    throw redirect(303, ACCOUNT_SETUP_PATH);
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
