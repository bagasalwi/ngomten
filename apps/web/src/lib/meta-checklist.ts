/**
 * Siapkan publikasi → Cek: the answer of POST /api/social/instagram/token { token } as a
 * checklist, one plain sentence per check. A check that depends on a failed one waits.
 */
export type TokenLookup = {
  accounts: Array<{ igUserId: string; username: string; pageName: string }>;
  missingScopes: string[];
  expiresAt: string | null;
  shortLived: boolean;
  problem: string | null;
  pagesWithoutInstagram: string[];
  scopesKnown: boolean;
  /** The token may post to the Facebook Page too (pages_manage_posts). */
  facebookReady?: boolean;
};

export type TokenCheckId = "read" | "pages" | "instagram" | "scopes" | "facebook" | "expiry";
export interface TokenCheck {
  id: TokenCheckId;
  state: "ok" | "fail" | "warn" | "waiting";
  text: string;
  /** Where to go to fix it: the Token step or Persiapan; "perpanjang" = extend before connecting. */
  fix?: "token" | "persiapan" | "perpanjang";
}

const WAITING = "Diperiksa setelah langkah di atas beres.";
const ORDER: TokenCheckId[] = ["read", "pages", "instagram", "scopes", "expiry"];

function timeLeft(expiresAt: string | null, now: Date): string {
  const ms = expiresAt ? Date.parse(expiresAt) - now.getTime() : NaN;
  if (!Number.isFinite(ms)) return "kurang dari sehari";
  if (ms < 3_600_000) return `${Math.max(1, Math.round(ms / 60_000))} menit`;
  return `${Math.round(ms / 3_600_000)} jam`;
}

export function tokenChecklist(answer: { lookup: TokenLookup } | { error: string }, now = new Date()): TokenCheck[] {
  const checks: TokenCheck[] = [];
  const waitRest = () => {
    for (const id of ORDER.slice(checks.length)) checks.push({ id, state: "waiting", text: WAITING });
    return checks;
  };
  if ("error" in answer) {
    checks.push({ id: "read", state: "fail", text: "Token ini tidak bisa dibaca. Salin ulang dari Graph API Explorer.", fix: "token" });
    return waitRest();
  }
  const { lookup } = answer;
  checks.push({ id: "read", state: "ok", text: "Token terbaca" });

  const pageNames = [...new Set([...lookup.accounts.map((account) => account.pageName), ...lookup.pagesWithoutInstagram].filter(Boolean))];
  if (!pageNames.length && !lookup.accounts.length) {
    checks.push({ id: "pages", state: "fail", text: "Token ini tidak membuka Halaman mana pun. Ulangi langkah Token dan pilih Halaman Anda.", fix: "token" });
    return waitRest();
  }
  checks.push({ id: "pages", state: "ok", text: `Halaman Facebook ditemukan: ${pageNames.join(", ")}` });

  if (!lookup.accounts.length) {
    const page = lookup.pagesWithoutInstagram[0] || "Anda";
    checks.push({ id: "instagram", state: "fail", text: `Halaman ${page} belum terhubung ke akun Instagram.`, fix: "persiapan" });
    return waitRest();
  }
  checks.push({
    id: "instagram", state: "ok",
    text: lookup.accounts.length === 1 ? `Akun Instagram: @${lookup.accounts[0].username}` : `${lookup.accounts.length} akun Instagram, pilih satu`,
  });

  if (!lookup.scopesKnown) checks.push({ id: "scopes", state: "warn", text: "Izin belum bisa dibaca; dicek lagi saat menghubungkan." });
  else if (lookup.missingScopes.length) checks.push({ id: "scopes", state: "fail", text: `Izin yang belum dicentang: ${lookup.missingScopes.join(", ")}`, fix: "token" });
  else checks.push({ id: "scopes", state: "ok", text: "Izin publikasi lengkap" });

  // Facebook is a bonus: without it Instagram still connects.
  if (lookup.scopesKnown && lookup.facebookReady !== undefined) {
    checks.push(lookup.facebookReady
      ? { id: "facebook", state: "ok", text: "Bisa memposting ke Halaman Facebook juga" }
      : { id: "facebook", state: "warn", text: "Belum bisa memposting ke Halaman Facebook. Centang juga pages_manage_posts kalau mau sekalian ke Facebook." });
  }

  // No expiry and no scopes: Meta's token debugger could not be read, so the expiry is unknown.
  if (lookup.shortLived) checks.push({ id: "expiry", state: "warn", text: `Token ini berakhir dalam ${timeLeft(lookup.expiresAt, now)}. Di langkah berikutnya kita buat jadi jangka panjang.`, fix: "perpanjang" });
  else if (!lookup.expiresAt && !lookup.scopesKnown) checks.push({ id: "expiry", state: "warn", text: "Masa berlaku belum bisa dibaca. Token dari Graph API Explorer berlaku satu jam; perpanjang lewat langkah Perpanjang kalau belum." });
  else checks.push({ id: "expiry", state: "ok", text: "Token Halaman tidak kedaluwarsa" });
  return checks;
}

/** What the Cek step offers next: fix a failed check, extend a short-lived token, or connect. */
export function tokenNext(checks: TokenCheck[]): "connect" | "extend" | "fix" {
  if (checks.some((check) => check.state === "fail" || check.state === "waiting")) return "fix";
  if (checks.some((check) => check.fix === "perpanjang")) return "extend";
  return "connect";
}
