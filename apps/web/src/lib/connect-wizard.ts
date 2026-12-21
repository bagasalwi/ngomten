type Account = { status: string } | null;

/**
 * Siapkan publikasi → Akun: what starts ticked. Only what still needs connecting (no account, or
 * one that needs a new login); with nothing left to do, Instagram, so the wizard can redo it.
 */
export function initialPlatforms(instagram: Account, tiktok: Account, tiktokEnabled: boolean): { instagram: boolean; tiktok: boolean } {
  const needs = (account: Account) => !account || account.status === "needs_login";
  const choice = { instagram: needs(instagram), tiktok: tiktokEnabled && needs(tiktok) };
  if (!choice.instagram && !choice.tiktok) choice.instagram = true;
  return choice;
}
