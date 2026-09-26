import { redirect, json, type Handle } from "@sveltejs/kit";
import { verifySessionToken, rehydrateUser, SESSION_COOKIE_NAME, type AuthUser } from "$lib/server/auth";

export const handle: Handle = async ({ event, resolve }) => {
  const token = event.cookies.get(SESSION_COOKIE_NAME);
  const sessionUser: AuthUser | null = token ? verifySessionToken(token) : null;
  const user: AuthUser | null = sessionUser ? await rehydrateUser(sessionUser).catch(() => null) : null;

  (event.locals as any).user = user;

  const pathname = event.url.pathname;

  // Whitelist public endpoints:
  // - /login
  // - /api/auth/*
  // - /api/storage/* (crucial for Playwright/FFmpeg renderer and social platform crawler access)
  // - static assets (logos, images, favicon)
  const isPublicRoute =
    pathname === "/login" ||
    pathname.startsWith("/api/auth/") ||
    pathname.startsWith("/api/storage/") ||
    pathname.startsWith("/logos/") ||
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

  return resolve(event);
};
