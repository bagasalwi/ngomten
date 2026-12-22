/**
 * Playback keys in the Reels editor (12 Nov 2026, audit item 20): Space or K plays and pauses,
 * the arrows step 0,1 s (Shift: 1 s), J and L jump a second, Home goes to the start. Never while
 * typing, never over a control that uses the key itself.
 */
import { describe, expect, test } from "bun:test";
import { playbackKey, EDITOR_SHORTCUTS } from "../apps/web/src/lib/editor-keys";

const key = (k: string, extra: Record<string, boolean> = {}) => ({ key: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...extra });
const page = { tag: "BODY" };

describe("pintasan putar di editor Reels", () => {
  test("Space and K play or pause", () => {
    expect(playbackKey(key(" "), page)).toEqual({ action: "toggle" });
    expect(playbackKey(key("k"), page)).toEqual({ action: "toggle" });
    expect(playbackKey(key("K"), page)).toEqual({ action: "toggle" });
  });

  test("arrows step, Shift makes it a second, J and L jump a second, Home goes to the start", () => {
    expect(playbackKey(key("ArrowRight"), page)).toEqual({ action: "seek", delta: 0.1 });
    expect(playbackKey(key("ArrowLeft"), page)).toEqual({ action: "seek", delta: -0.1 });
    expect(playbackKey(key("ArrowRight", { shiftKey: true }), page)).toEqual({ action: "seek", delta: 1 });
    expect(playbackKey(key("ArrowLeft", { shiftKey: true }), page)).toEqual({ action: "seek", delta: -1 });
    expect(playbackKey(key("j"), page)).toEqual({ action: "seek", delta: -1 });
    expect(playbackKey(key("l"), page)).toEqual({ action: "seek", delta: 1 });
    expect(playbackKey(key("Home"), page)).toEqual({ action: "start" });
  });

  test("never while typing", () => {
    for (const target of [{ tag: "TEXTAREA" }, { tag: "INPUT", type: "text" }, { tag: "INPUT", type: "number" }, { tag: "DIV", editable: true }, { tag: "SELECT" }]) {
      expect(playbackKey(key(" "), target)).toBeNull();
      expect(playbackKey(key("k"), target)).toBeNull();
      expect(playbackKey(key("ArrowLeft"), target)).toBeNull();
      expect(playbackKey(key("Home"), target)).toBeNull();
    }
  });

  test("a control keeps the key it uses itself", () => {
    // Space presses a focused button; K still plays.
    expect(playbackKey(key(" "), { tag: "BUTTON" })).toBeNull();
    expect(playbackKey(key("k"), { tag: "BUTTON" })).toEqual({ action: "toggle" });
    expect(playbackKey(key("ArrowRight"), { tag: "BUTTON" })).toEqual({ action: "seek", delta: 0.1 });
    // A slider, a timeline clip, a segmented control and a focus pad move with the arrows.
    expect(playbackKey(key("ArrowRight"), { tag: "INPUT", type: "range" })).toBeNull();
    expect(playbackKey(key("ArrowLeft"), { tag: "DIV", ownsArrows: true })).toBeNull();
    expect(playbackKey(key(" "), { tag: "INPUT", type: "checkbox" })).toBeNull();
    expect(playbackKey(key("k"), { tag: "INPUT", type: "range" })).toEqual({ action: "toggle" });
  });

  test("with Ctrl, Cmd or Alt the key belongs to something else", () => {
    expect(playbackKey(key("k", { ctrlKey: true }), page)).toBeNull();
    expect(playbackKey(key(" ", { metaKey: true }), page)).toBeNull();
    expect(playbackKey(key("ArrowLeft", { altKey: true }), page)).toBeNull();
    expect(playbackKey(key("x"), page)).toBeNull();
  });

  test("the help lists the editor's keys", () => {
    const labels = EDITOR_SHORTCUTS.map((row) => row.label);
    expect(labels).toContain("Putar atau jeda video");
    expect(labels).toContain("Tebalkan kata yang dipilih di judul");
    expect(EDITOR_SHORTCUTS.every((row) => row.keys.length > 0)).toBe(true);
  });
});

test("S splits the video at the playhead, never while typing", () => {
  expect(playbackKey({ key: "s" }, { tag: "BODY" })).toEqual({ action: "split" });
  expect(playbackKey({ key: "S" }, { tag: "BUTTON" })).toEqual({ action: "split" });
  expect(playbackKey({ key: "s" }, { tag: "TEXTAREA" })).toBeNull();
  expect(playbackKey({ key: "s", ctrlKey: true }, { tag: "BODY" })).toBeNull();
});
