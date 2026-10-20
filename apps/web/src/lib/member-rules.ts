/** Member management rules, shared by /api/members and the Anggota page (disabled menu items). */
/** Who acts and on whom, for the rules below. */
export interface MemberActor { userId: string; appAdmin: boolean }
export interface MemberTarget { userId: string; appAdmin: boolean; otherWorkspaces: number }
export type MemberAction = "role" | "remove" | "password";

/**
 * Why an action is refused, or null. A workspace admin cannot change or remove themselves (no
 * lock-out) nor touch an App Admin's membership; a password is reset only for an account that
 * belongs to this workspace alone. The App Admin may do everything except reset another App
 * Admin's password here.
 */
export function memberActionError(actor: MemberActor, target: MemberTarget, action: MemberAction): string | null {
  if (!actor.appAdmin && target.userId === actor.userId) {
    return action === "remove" ? "Anda tidak bisa mengeluarkan diri sendiri. Minta admin lain." : "Anda tidak bisa mengubah peran atau password Anda sendiri di sini.";
  }
  if (target.appAdmin && (!actor.appAdmin || action === "password")) return "Akun App Admin hanya bisa diatur dari halaman Pengguna.";
  if (action === "password" && !actor.appAdmin && target.otherWorkspaces > 0) {
    return "Akun ini juga dipakai di workspace lain, jadi password-nya hanya bisa diatur ulang oleh App Admin.";
  }
  return null;
}
