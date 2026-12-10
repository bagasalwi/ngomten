import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@ngomten/database";
import { isSameOrigin } from "$lib/server/users";
import { requireAppAdmin } from "$lib/server/workspace";
import { disableTwoFactor, twoFactorStatus } from "$lib/server/two-factor";
import { auditAccount } from "$lib/server/account";

/**
 * App Admin: turn off a person's two-step verification (phone and recovery codes both lost).
 * Their sessions end; they sign in with the password and can turn it on again.
 */
export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
  const admin = requireAppAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const status = await twoFactorStatus(params.id);
  if (!status.enabled) return json({ error: "Verifikasi dua langkah akun ini tidak aktif." }, { status: 409 });
  await disableTwoFactor(params.id);
  await db.update(schema.users).set({ sessionVersion: sql.raw("session_version + 1"), updatedAt: new Date() }).where(eq(schema.users.id, params.id));
  await auditAccount("account.two_factor_reset_by_admin", params.id, admin.id);
  return json({ success: true });
};
