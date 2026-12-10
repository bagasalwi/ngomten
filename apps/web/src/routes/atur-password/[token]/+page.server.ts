import type { PageServerLoad } from "./$types";
import { findAuthToken } from "$lib/server/auth-tokens";
import { clientAddress, LIMITS, rateLimited } from "$lib/server/rate-limit";

/** A password link from email: who it is for and what kind ("reset" or "invite"), or that it no longer works. */
export const load: PageServerLoad = async ({ params, request, getClientAddress }) => {
  if (rateLimited(`password-link:${clientAddress(request, getClientAddress)}`, LIMITS.passwordLink)) return { valid: false as const, throttled: true };
  const link = await findAuthToken(params.token);
  if (!link) return { valid: false as const, throttled: false };
  return { valid: true as const, purpose: link.purpose, name: link.name, username: link.username, expiresAt: link.expiresAt.toISOString() };
};
