/** Member management rules, shared by /api/members and the Anggota page (disabled menu items). */
/** Who acts and on whom, for the rules below. */
export interface MemberActor { userId: string; appAdmin: boolean }
export interface MemberTarget {
  userId: string;
  appAdmin: boolean;
  otherWorkspaces: number;
  /** The account was created from this workspace's Anggota page (users.created_in_workspace_id). */
  createdHere: boolean;
}
export type MemberAction = "role" | "remove" | "password";

/**
 * Why an action is refused, or null. A workspace admin cannot change or remove themselves (no
 * lock-out) nor touch an App Admin's membership. A workspace admin resets a password only for an
 * account this workspace created that belongs to no other workspace: anyone else's account (one
 * they were invited with, or one shared with another media) stays with its owner and the App
 * Admin. The App Admin may do everything except reset another App Admin's password here.
 */
export function memberActionError(actor: MemberActor, target: MemberTarget, action: MemberAction): string | null {
  if (!actor.appAdmin && target.userId === actor.userId) {
    return action === "remove" ? "Anda tidak bisa mengeluarkan diri sendiri. Minta admin lain." : "Anda tidak bisa mengubah peran atau password Anda sendiri di sini.";
  }
  if (target.appAdmin && (!actor.appAdmin || action === "password")) return "Akun App Admin hanya bisa diatur dari halaman Pengguna.";
  if (action === "password" && !actor.appAdmin) {
    if (target.otherWorkspaces > 0) return "Akun ini juga dipakai di workspace lain, jadi password-nya hanya bisa diatur ulang oleh App Admin.";
    if (!target.createdHere) return "Akun ini tidak dibuat dari workspace ini, jadi password-nya hanya bisa diatur ulang oleh pemiliknya atau App Admin.";
  }
  return null;
}
