import { json, redirect } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { SESSION_COOKIE_NAME } from "$lib/server/auth";
import { WORKSPACE_COOKIE } from "$lib/server/workspace";
import { PENDING_COOKIE } from "$lib/server/sign-in";

function signOut(cookies: Parameters<RequestHandler>[0]["cookies"]) {
  cookies.delete(SESSION_COOKIE_NAME, { path: "/" });
  cookies.delete(WORKSPACE_COOKIE, { path: "/" });
  cookies.delete(PENDING_COOKIE, { path: "/" });
}

/**
 * Keluar: POST only (a button or a form), so a link or an image on another site cannot sign
 * anyone out; SvelteKit refuses cross-site form posts. A form post goes on to /login.
 */
export const POST: RequestHandler = async ({ cookies, request }) => {
  signOut(cookies);
  const type = request.headers.get("content-type") || "";
  if (/application\/x-www-form-urlencoded|multipart\/form-data/i.test(type)) throw redirect(303, "/login");
  return json({ success: true });
};

/** An old bookmark of the sign-out link: nothing happens, back to the app. */
export const GET: RequestHandler = async () => {
  throw redirect(303, "/");
};
