import { describe, expect, test } from "bun:test";
import { tokenChecklist, tokenNext, type TokenLookup } from "../apps/web/src/lib/meta-checklist";

// Siapkan publikasi → Cek: what a pasted token reaches, as a checklist of plain sentences.
const NOW = new Date("2026-12-21T10:00:00Z");
const lookup = (extra: Partial<TokenLookup> = {}): TokenLookup => ({
  accounts: [{ igUserId: "178", username: "mokultur", pageName: "Mokultur" }], missingScopes: [], expiresAt: null, shortLived: false,
  problem: null, pagesWithoutInstagram: [], scopesKnown: true, ...extra,
});
const states = (checks: ReturnType<typeof tokenChecklist>) => checks.map((check) => `${check.id}:${check.state}`);

describe("tokenChecklist", () => {
  test("a long-lived token that reaches everything: all ok, connect", () => {
    const checks = tokenChecklist({ lookup: lookup() }, NOW);
    expect(states(checks)).toEqual(["read:ok", "pages:ok", "instagram:ok", "scopes:ok", "expiry:ok"]);
    expect(checks.map((check) => check.text)).toEqual([
      "Token terbaca", "Halaman Facebook ditemukan: Mokultur", "Akun Instagram: @mokultur", "Izin publikasi lengkap", "Token Halaman tidak kedaluwarsa",
    ]);
    expect(tokenNext(checks)).toBe("connect");
  });

  test("a token Meta can't read: the rest waits", () => {
    const checks = tokenChecklist({ error: "Token tidak valid atau sudah kedaluwarsa." }, NOW);
    expect(states(checks)).toEqual(["read:fail", "pages:waiting", "instagram:waiting", "scopes:waiting", "expiry:waiting"]);
    expect(checks[0].text).toBe("Token ini tidak bisa dibaca. Salin ulang dari Graph API Explorer.");
    expect(checks[1].text).toBe("Diperiksa setelah langkah di atas beres.");
    expect(checks[0].fix).toBe("token");
    expect(tokenNext(checks)).toBe("fix");
  });

  test("no Page at all", () => {
    const checks = tokenChecklist({ lookup: lookup({ accounts: [], problem: "x" }) }, NOW);
    expect(states(checks).slice(0, 3)).toEqual(["read:ok", "pages:fail", "instagram:waiting"]);
    expect(checks[1].text).toBe("Token ini tidak membuka Halaman mana pun. Ulangi langkah Token dan pilih Halaman Anda.");
  });

  test("a Page without Instagram names the Page and points to Persiapan", () => {
    const checks = tokenChecklist({ lookup: lookup({ accounts: [], problem: "x", pagesWithoutInstagram: ["Ngobrolin Kultur"] }) }, NOW);
    expect(states(checks).slice(0, 3)).toEqual(["read:ok", "pages:ok", "instagram:fail"]);
    expect(checks[1].text).toBe("Halaman Facebook ditemukan: Ngobrolin Kultur");
    expect(checks[2]).toMatchObject({ text: "Halaman Ngobrolin Kultur belum terhubung ke akun Instagram.", fix: "persiapan" });
  });

  test("several Instagram accounts: pick one", () => {
    const two = lookup({ accounts: [{ igUserId: "1", username: "a", pageName: "A" }, { igUserId: "2", username: "b", pageName: "B" }] });
    expect(tokenChecklist({ lookup: two }, NOW)[2].text).toBe("2 akun Instagram, pilih satu");
  });

  test("missing permissions are named; unknown ones only warn", () => {
    const missing = tokenChecklist({ lookup: lookup({ missingScopes: ["instagram_content_publish", "pages_read_engagement"] }) }, NOW);
    expect(missing[3]).toMatchObject({ state: "fail", text: "Izin yang belum dicentang: instagram_content_publish, pages_read_engagement", fix: "token" });
    expect(tokenNext(missing)).toBe("fix");
    const unknown = tokenChecklist({ lookup: lookup({ scopesKnown: false }) }, NOW);
    expect(unknown[3]).toMatchObject({ state: "warn", text: "Izin belum bisa dibaca; dicek lagi saat menghubungkan." });
    expect(tokenNext(unknown)).toBe("connect");
  });

  test("a short-lived token goes to Perpanjang first", () => {
    const hour = tokenChecklist({ lookup: lookup({ shortLived: true, expiresAt: "2026-12-21T11:00:00.000Z" }) }, NOW);
    expect(hour[4]).toMatchObject({ state: "warn", text: "Token ini berakhir dalam 1 jam. Di langkah berikutnya kita buat jadi jangka panjang." });
    expect(tokenNext(hour)).toBe("extend");
    const minutes = tokenChecklist({ lookup: lookup({ shortLived: true, expiresAt: "2026-12-21T10:25:00.000Z" }) }, NOW);
    expect(minutes[4].text).toBe("Token ini berakhir dalam 25 menit. Di langkah berikutnya kita buat jadi jangka panjang.");
  });
});

describe("posting to the Facebook Page", () => {
  test("said when the token can, and how to add it when it can't; it never blocks connecting", () => {
    const can = tokenChecklist({ lookup: lookup({ facebookReady: true }) }, NOW);
    expect(can.find((check) => check.id === "facebook")).toMatchObject({ state: "ok", text: "Bisa memposting ke Halaman Facebook juga" });
    const cannot = tokenChecklist({ lookup: lookup({ facebookReady: false }) }, NOW);
    expect(cannot.find((check) => check.id === "facebook")).toMatchObject({ state: "warn", text: "Belum bisa memposting ke Halaman Facebook. Centang juga pages_manage_posts kalau mau sekalian ke Facebook." });
    expect(tokenNext(cannot)).toBe("connect");
    // Permissions that couldn't be read say nothing about Facebook.
    expect(tokenChecklist({ lookup: lookup({ scopesKnown: false, facebookReady: false }) }, NOW).some((check) => check.id === "facebook")).toBe(false);
  });
});

// Final review: when Meta's token debugger could not be read, the expiry is unknown, yet the
// checklist said the token never expires.
describe("an unreadable expiry", () => {
  test("says it could not be read, without claiming the token never expires", () => {
    const checks = tokenChecklist({ lookup: lookup({ scopesKnown: false, missingScopes: [], expiresAt: null, shortLived: false }) }, NOW);
    const expiry = checks.find((check) => check.id === "expiry")!;
    expect(expiry.state).toBe("warn");
    expect(expiry.text).toBe("Masa berlaku belum bisa dibaca. Token dari Graph API Explorer berlaku satu jam; perpanjang lewat langkah Perpanjang kalau belum.");
    expect(tokenNext(checks)).toBe("connect");
  });
});
