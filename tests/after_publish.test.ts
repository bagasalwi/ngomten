import { describe, expect, test } from "bun:test";
import { AFTER_PUBLISH_DELAYS, changeAfterPublish, DEFAULT_AFTER_PUBLISH, readAfterPublish, tidyHold, tidyTriggers, type TidyInput, type TidyPublication } from "../packages/shared/src/after-publish";

const now = new Date("2026-12-23T05:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
const post = (change: Partial<TidyPublication> = {}): TidyPublication => ({ id: "pub_1", platform: "instagram", status: "published", postId: "post_1", socialAccountId: "acc_1", outputId: "out_1", publishedAt: ago(2), updatedAt: ago(2), options: { kind: "reels" }, settings: null, ...change });
const hold = (change: Partial<TidyInput> = {}) => tidyHold({ publications: [post()], outputs: [{ id: "out_1", status: "rendered" }], renders: [{ outputId: "out_1", completedAt: ago(3) }], now, delayDays: 1, ...change });

describe("the setting", () => {
  test("off until someone turns it on; anything unreadable is off", () => {
    for (const raw of [undefined, null, "x", 3, [], {}, { deleteFilesSince: true, archiveSince: "kemarin", delayDays: 2 }]) expect(readAfterPublish(raw)).toEqual(DEFAULT_AFTER_PUBLISH);
  });
  test("a switch keeps the moment it was turned on; off and on again starts anew", () => {
    const on = changeAfterPublish(DEFAULT_AFTER_PUBLISH, { deleteFiles: true }, now) as any;
    expect(on.value).toEqual({ deleteFilesSince: now.toISOString(), archiveSince: null, delayDays: 1 });
    const later = new Date(now.getTime() + 60_000);
    expect((changeAfterPublish(on.value, { deleteFiles: true, archive: true, delayDays: 0 }, later) as any).value).toEqual({ deleteFilesSince: now.toISOString(), archiveSince: later.toISOString(), delayDays: 0 });
    const off = (changeAfterPublish(on.value, { deleteFiles: false }, later) as any).value;
    expect(off.deleteFilesSince).toBeNull();
    expect((changeAfterPublish(off, { deleteFiles: true }, later) as any).value.deleteFilesSince).toBe(later.toISOString());
    expect(readAfterPublish(JSON.parse(JSON.stringify(on.value)))).toEqual(on.value);
  });
  test("bad values are refused", () => {
    for (const bad of [null, "x", [], { deleteFiles: "ya" }, { archive: 1 }, { delayDays: 2 }, { delayDays: "1" }]) expect(changeAfterPublish(DEFAULT_AFTER_PUBLISH, bad)).toHaveProperty("error");
    for (const delayDays of AFTER_PUBLISH_DELAYS) expect(changeAfterPublish(DEFAULT_AFTER_PUBLISH, { delayDays })).toHaveProperty("value");
  });
});

describe("which posts start it", () => {
  const since = ago(5);
  const starts = (change: Partial<TidyPublication>, action: "files" | "archive" = "files") => tidyTriggers([post(change)], action, since).length === 1;
  test("a feed post or Reels on Instagram or Facebook", () => {
    expect([starts({}), starts({ platform: "facebook" }), starts({ options: { kind: "carousel" } }), starts({ options: JSON.stringify({ kind: "photo" }) })]).toEqual([true, true, true, true]);
  });
  test("never TikTok, a Story, a mark by hand, or something not live", () => {
    expect([starts({ platform: "tiktok" }), starts({ options: { kind: "story" } }), starts({ settings: { manual: true } }), starts({ settings: '{"manual":true}' }), starts({ socialAccountId: null }), starts({ postId: null }), starts({ status: "queued" }), starts({ status: "failed" })]).toEqual(Array(8).fill(false));
  });
  test("nothing from before the switch was turned on, and each post once per action", () => {
    expect(starts({ publishedAt: ago(6) })).toBe(false);
    expect(starts({ publishedAt: null })).toBe(false);
    expect(starts({ settings: { tidied: { files: now.toISOString() } } })).toBe(false);
    expect(starts({ settings: { tidied: { files: now.toISOString() } } }, "archive")).toBe(true);
  });
});

describe("what keeps a content as it is", () => {
  test("nothing: its only design is out and the time has passed", () => expect(hold()).toBeNull());
  test("the chosen time, from the last post of any kind", () => {
    expect(hold({ delayDays: 3 })).toBe("delay");
    expect(hold({ delayDays: 0 })).toBeNull();
    expect(hold({ publications: [post(), post({ id: "pub_fb", platform: "facebook", publishedAt: ago(0.5) })] })).toBe("delay");
  });
  test("a post still on its way on any platform, TikTok included, or its job still running", () => {
    for (const status of ["queued", "processing", "scheduled", "pending", "publishing", "entah"]) expect(hold({ publications: [post(), post({ id: "p2", platform: "tiktok", status, publishedAt: null })] })).toBe("waiting");
    // Published, but its Story is still being made from the file.
    expect(hold({ running: new Set(["pub_1"]) })).toBe("waiting");
  });
  test("a failed or unclear post for two weeks (Coba lagi needs the file); a cancelled one does not", () => {
    for (const status of ["failed", "needs_action"]) {
      expect(hold({ publications: [post(), post({ id: "p2", platform: "facebook", status, publishedAt: null, updatedAt: ago(13) })] })).toBe("trouble");
      expect(hold({ publications: [post(), post({ id: "p2", platform: "facebook", status, publishedAt: null, updatedAt: ago(15) })] })).toBeNull();
    }
    expect(hold({ publications: [post(), post({ id: "p2", status: "cancelled", publishedAt: null })] })).toBeNull();
  });
  test("another design that is rendered and not posted; an untouched draft does not", () => {
    expect(hold({ outputs: [{ id: "out_1", status: "rendered" }, { id: "out_2", status: "rendered" }] })).toBe("unposted");
    expect(hold({ outputs: [{ id: "out_1", status: "rendering" }, { id: "out_2", status: "rendering" }] })).toBe("unposted");
    expect(hold({ outputs: [{ id: "out_1", status: "rendered" }, { id: "out_2", status: "draft" }] })).toBeNull();
  });
  test("a render made after the post went out: a new version nobody posted yet", () => {
    expect(hold({ renders: [{ outputId: "out_1", completedAt: ago(1) }] })).toBe("newer-render");
    expect(hold({ renders: [{ outputId: "out_1", completedAt: null }] })).toBeNull();
  });
});
