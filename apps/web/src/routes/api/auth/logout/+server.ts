import { json, redirect } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { SESSION_COOKIE_NAME } from "$lib/server/auth";
import { WORKSPACE_COOKIE } from "$lib/server/workspace";

export const POST: RequestHandler = async ({ cookies }) => {
  cookies.delete(SESSION_COOKIE_NAME, { path: "/" });
  cookies.delete(WORKSPACE_COOKIE, { path: "/" });
  return json({ success: true });
};

export const GET: RequestHandler = async ({ cookies }) => {
  cookies.delete(SESSION_COOKIE_NAME, { path: "/" });
  cookies.delete(WORKSPACE_COOKIE, { path: "/" });
  throw redirect(303, "/login");
};
