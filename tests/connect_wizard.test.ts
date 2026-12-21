import { describe, expect, test } from "bun:test";
import { initialPlatforms } from "../apps/web/src/lib/connect-wizard";

// Siapkan publikasi → Akun: what starts ticked. Final review: Instagram was ticked while it was
// already connected and only TikTok was missing, sending people through the token steps again.
describe("initialPlatforms", () => {
  const ok = { status: "active" }, relogin = { status: "needs_login" };
  test("ticks only what still needs connecting", () => {
    expect(initialPlatforms(ok, null, true)).toEqual({ instagram: false, tiktok: true });
    expect(initialPlatforms(null, ok, true)).toEqual({ instagram: true, tiktok: false });
    expect(initialPlatforms(null, null, true)).toEqual({ instagram: true, tiktok: true });
  });
  test("an account that needs a new login counts as not connected", () => {
    expect(initialPlatforms(relogin, ok, true)).toEqual({ instagram: true, tiktok: false });
    expect(initialPlatforms(ok, relogin, true)).toEqual({ instagram: false, tiktok: true });
  });
  test("TikTok off on this server is never ticked; with everything connected Instagram is, to redo it", () => {
    expect(initialPlatforms(ok, null, false)).toEqual({ instagram: true, tiktok: false });
    expect(initialPlatforms(ok, ok, true)).toEqual({ instagram: true, tiktok: false });
  });
});
