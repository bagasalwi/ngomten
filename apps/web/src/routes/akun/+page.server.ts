import type { PageServerLoad } from "./$types";
import { error } from "@sveltejs/kit";
import { mailEnabled } from "$lib/server/mail";
import { currentDeviceHash, recentSignIns } from "$lib/server/sign-in";
import { getAuthSecuritySettings, twoFactorStatus } from "$lib/server/two-factor";

/** Akun: the signed-in person's profile, password, two-step verification and sign-in history. */
export const load: PageServerLoad = async ({ locals, cookies }) => {
  const user = locals.user;
  if (!user) throw error(401, "Silakan login terlebih dahulu");
  const [status, signIns, settings] = await Promise.all([
    twoFactorStatus(user.id),
    recentSignIns(user.id, currentDeviceHash(cookies)),
    getAuthSecuritySettings(),
  ]);
  return {
    profile: { name: user.name, username: user.username, email: user.email },
    twoFactor: { enabled: status.enabled, enabledAt: status.enabledAt?.toISOString() ?? null, recoveryCodesLeft: status.recoveryCodesLeft },
    /** An App Admin may not turn it off while the App Admin rule is on. */
    twoFactorLocked: user.role === "admin" && settings.requireTwoFactorForAdmins,
    signIns: signIns.map((event) => ({ ...event, createdAt: event.createdAt.toISOString() })),
    mail: mailEnabled(),
  };
};
