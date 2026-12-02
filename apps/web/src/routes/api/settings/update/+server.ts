import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { adminGuard } from "$lib/server/auth";
import { isSameOrigin } from "$lib/server/users";
import { startUpdate, updateInfo } from "$lib/server/self-update";

/** GET ?check=1 — Pembaruan aplikasi (App Admin): the installed version, what origin has, the last run. `check` asks origin first. */
export const GET: RequestHandler = async ({ locals, url }) => {
  const denied = await adminGuard(locals);
  if (denied) return denied;
  return json(await updateInfo(url.searchParams.get("check") === "1"));
};

/** POST — starts the update (scripts/self-update.sh). Takes no input: the script decides everything. 202 once it runs. */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const denied = await adminGuard(locals);
  if (denied) return denied;
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const error = await startUpdate();
  return error ? json({ error }, { status: 409 }) : json({ started: true }, { status: 202 });
};
