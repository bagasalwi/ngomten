import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { auditAccount, checkCurrentPassword } from "$lib/server/account";
import { confirmTwoFactorSetup, disableTwoFactor, getAuthSecuritySettings, newRecoveryCodes, startTwoFactorSetup, twoFactorStatus } from "$lib/server/two-factor";

/**
 * Verifikasi dua langkah for the signed-in account. { action }:
 * - "setup" { password }: a new secret and its QR code (not active until "enable");
 * - "enable" { code }: the first code turns it on; the recovery codes come back once;
 * - "codes" { password }: new recovery codes (the old ones stop working);
 * - "disable" { password }: off (not for an App Admin while the App Admin rule is on).
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const user = locals.user;
  if (!user || locals.apiToken) return json({ error: "Unauthorized" }, { status: 401 });
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const action = typeof body?.action === "string" ? body.action : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const noStore = { headers: { "Cache-Control": "no-store" } };

  if (action === "setup") {
    const problem = await checkCurrentPassword(user.id, password);
    if (problem) return json({ success: false, errors: { password: problem } }, { status: 400 });
    const result = await startTwoFactorSetup(user);
    if ("error" in result) return json({ success: false, error: result.error }, { status: 409 });
    return json({ success: true, key: result.secret, uri: result.uri, qrDataUrl: result.qrDataUrl }, noStore);
  }
  if (action === "enable") {
    const result = await confirmTwoFactorSetup(user.id, typeof body?.code === "string" ? body.code : "");
    if ("error" in result) return json({ success: false, errors: { code: result.error } }, { status: 400 });
    await auditAccount("account.two_factor_enabled", user.id, user.id);
    return json({ success: true, recoveryCodes: result.recoveryCodes }, noStore);
  }
  if (action === "codes" || action === "disable") {
    const status = await twoFactorStatus(user.id);
    if (!status.enabled) return json({ success: false, error: "Verifikasi dua langkah belum aktif." }, { status: 409 });
    const problem = await checkCurrentPassword(user.id, password);
    if (problem) return json({ success: false, errors: { password: problem } }, { status: 400 });
    if (action === "codes") {
      const recoveryCodes = await newRecoveryCodes(user.id);
      await auditAccount("account.recovery_codes_renewed", user.id, user.id);
      return json({ success: true, recoveryCodes }, noStore);
    }
    if (user.role === "admin" && (await getAuthSecuritySettings()).requireTwoFactorForAdmins) {
      return json({ success: false, error: "Verifikasi dua langkah wajib untuk App Admin di server ini." }, { status: 403 });
    }
    await disableTwoFactor(user.id);
    await auditAccount("account.two_factor_disabled", user.id, user.id);
    return json({ success: true });
  }
  return json({ success: false, error: "Unknown action" }, { status: 400 });
};
