import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { normalizeWaitlistEmail } from "$lib/waitlist";
import { clientAddress } from "$lib/server/rate-limit";

/** Public (see hooks.server.ts). A few sign-ups per address per window keeps scripted floods out. */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const recent = new Map<string, number[]>();

function allowed(key: string): boolean {
  const now = Date.now();
  const hits = (recent.get(key) || []).filter((at) => now - at < WINDOW_MS);
  if (hits.length >= MAX_PER_WINDOW) { recent.set(key, hits); return false; }
  hits.push(now);
  recent.set(key, hits);
  if (recent.size > 5000) for (const [k, v] of recent) if (!v.some((at) => now - at < WINDOW_MS)) recent.delete(k);
  return true;
}

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
  const body = await request.json().catch(() => null);
  // A field people never see: filled in, it is a bot. Answer as if it worked.
  if (body?.company) return json({ ok: true });
  const email = normalizeWaitlistEmail(body?.email);
  if (!email) return json({ error: "Enter a valid email address." }, { status: 400 });
  // The visitor behind Cloudflare/nginx, never the first (client-written) X-Forwarded-For value.
  const address = clientAddress(request, getClientAddress);
  if (!allowed(address)) return json({ error: "Too many tries. Please wait a few minutes." }, { status: 429 });
  // Signing up twice is fine: the first row stays and the answer is the same.
  await db.insert(schema.waitlistSignups)
    .values({ id: `wl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, email, source: "landing" })
    .onDuplicateKeyUpdate({ set: { email } });
  return json({ ok: true });
};
