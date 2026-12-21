import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@ngomten/database";
import { eq } from "drizzle-orm";
import { encryptSecret, socialService } from "@ngomten/publishing";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";
import { LIMITS, rateLimited } from "$lib/server/rate-limit";
import { accountRow, connectionOf, readSecret, type InstagramSecret } from "$lib/server/social-accounts";
import { accountNeedsLoginEvent, notifyPush } from "@ngomten/content-engine/src/push";

/**
 * POST { q } — Instagram's music search with the workspace's Instagram session (the composer's
 * "Musik" for a feed photo or carousel). Returns tracks with no session data; a refreshed session is
 * saved, and an ended one marks the account "perlu login".
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  if (rateLimited(`music-search:${user.id}`, LIMITS.musicSearch)) return json({ tracks: [], error: "Terlalu banyak pencarian musik. Tunggu sebentar." }, { status: 429 });
  const body = await request.json().catch(() => null);
  const query = typeof body?.q === "string" ? body.q.replace(/\s+/g, " ").trim().slice(0, 100) : "";
  if (!query) return json({ tracks: [], error: "Ketik judul lagu atau nama artis." }, { status: 400 });
  const account = await accountRow(workspace.id, "instagram");
  const secret = account ? readSecret<InstagramSecret>(account) : null;
  if (!account || !secret || account.status === "needs_login") return json({ tracks: [], error: "Akun Instagram perlu dihubungkan dulu." }, { status: 409 });
  // A token account has no session to search with (and Meta's API has no music).
  if (connectionOf(account.metadata) === "meta_token") return json({ tracks: [], error: "Musik Instagram tidak tersedia lewat token Meta." }, { status: 409 });

  const result = await socialService().post<{ ok: boolean; tracks: unknown[]; message?: string; needsLogin?: boolean; settings?: Record<string, unknown> | null }>(
    "/ig/music/search", { settings: secret.settings, proxy: secret.proxy || null, query }, 45_000,
  ).catch(() => null);
  if (!result) return json({ tracks: [], error: "Layanan publikasi belum bisa dihubungi. Coba lagi sebentar." }, { status: 503 });
  if (result.settings) await db.update(schema.socialAccounts).set({ secretData: encryptSecret({ ...secret, settings: result.settings }) }).where(eq(schema.socialAccounts.id, account.id));
  if (result.needsLogin) {
    await db.update(schema.socialAccounts).set({ status: "needs_login", statusMessage: result.message || null, updatedAt: new Date() }).where(eq(schema.socialAccounts.id, account.id));
    // The account was working until now (needs_login answers 409 above): tell the admins once.
    void notifyPush(accountNeedsLoginEvent({ id: account.id, workspaceId: workspace.id, platform: "instagram", username: account.username }));
  }
  return json(result.ok ? { tracks: result.tracks } : { tracks: [], error: result.message || "Pencarian musik gagal." }, { status: result.ok ? 200 : 502 });
};
