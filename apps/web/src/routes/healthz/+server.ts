import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { healthSummary } from "$lib/server/system-status";

/**
 * For monitors and the updater: 200 when the database answers (503 otherwise), plus whether the
 * worker was seen in the last two minutes. Public, nothing secret, never cached.
 */
export const GET: RequestHandler = async () => {
  const health = await healthSummary();
  return json(health, { status: health.ok ? 200 : 503, headers: { "cache-control": "no-store" } });
};
