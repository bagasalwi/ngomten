import { describe, expect, test } from "bun:test";
import { normalizeWaitlistEmail, WAITLIST_EMAIL_MAX } from "../apps/web/src/lib/waitlist";

describe("waitlist email", () => {
  test("tidies a valid address", () => {
    expect(normalizeWaitlistEmail("  Ana.Putri@Studio.co.id ")).toBe("ana.putri@studio.co.id");
    expect(normalizeWaitlistEmail("team+social@example.com")).toBe("team+social@example.com");
  });

  test("refuses what is not an email", () => {
    for (const raw of ["", "ana", "ana@", "@studio.com", "ana@studio", "ana studio@x.com", "<a>@x.com", null, 42, {}]) {
      expect(normalizeWaitlistEmail(raw)).toBeNull();
    }
  });

  test("refuses addresses that are too long", () => {
    expect(normalizeWaitlistEmail(`${"a".repeat(WAITLIST_EMAIL_MAX)}@x.com`)).toBeNull();
  });
});
