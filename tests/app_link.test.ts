import { describe, expect, it } from "bun:test";
import { APP_LINK_TTL_MS, appLinkUrl, createAppLink, redeemAppLink } from "../apps/web/src/lib/server/app-link";

/** Masuk di aplikasi: one-time codes that sign the Android app in. */
describe("app link codes", () => {
  it("works once, for the account that made it", () => {
    const { code } = createAppLink({ id: "usr_a", sessionVersion: 3 });
    expect(redeemAppLink(code)).toEqual({ userId: "usr_a", sessionVersion: 3 });
    expect(redeemAppLink(code)).toBeNull();
  });

  it("expires after two minutes", () => {
    const now = Date.now();
    const { code, expiresAt } = createAppLink({ id: "usr_b" }, now);
    expect(expiresAt).toBe(now + APP_LINK_TTL_MS);
    expect(redeemAppLink(code, now + APP_LINK_TTL_MS + 1)).toBeNull();
  });

  it("a new code of the same account cancels the open one", () => {
    const first = createAppLink({ id: "usr_c" });
    const second = createAppLink({ id: "usr_c" });
    expect(redeemAppLink(first.code)).toBeNull();
    expect(redeemAppLink(second.code)?.userId).toBe("usr_c");
    expect(redeemAppLink("not-a-code")).toBeNull();
  });

  it("puts the server and the code in the app's link", () => {
    expect(appLinkUrl("https://contoh.id", "abc_-1")).toBe("ngomten://masuk?server=https%3A%2F%2Fcontoh.id&code=abc_-1");
  });
});
