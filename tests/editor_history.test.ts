import { expect, test } from "bun:test";
import { EditHistory, takenBack } from "../apps/web/src/lib/editor-history";

test("changes that follow one another quickly share one undo point", () => {
  const history = new EditHistory<string>();
  history.record("a");
  history.record("b");
  expect(history.undo((target) => `now:${target}`)).toBe("a");
  expect(history.undo((target) => target)).toBeUndefined();
});

test("a step of another kind (the pages' order, a page added or removed) is always a point of its own", () => {
  const history = new EditHistory<string>();
  history.record("text");
  history.record("order", true);
  expect(history.undo((target) => target)).toBe("order");
  expect(history.undo((target) => target)).toBe("text");
});

test("a change right after a step of its own does not fold into it", () => {
  const history = new EditHistory<string>();
  history.record("order", true);
  history.record("text");
  expect(history.undo((target) => target)).toBe("text");
  expect(history.undo((target) => target)).toBe("order");
});

test("the last undo point can be looked at without undoing", () => {
  const history = new EditHistory<string>();
  expect(history.peek()).toBeUndefined();
  history.record("a");
  expect(history.peek()).toBe("a");
});

test("undo then redo walks back and forth, each step leaving its counterpart", () => {
  const history = new EditHistory<string>();
  history.record("before");
  expect(history.undo(() => "after")).toBe("before");
  expect(history.redo(() => "before")).toBe("after");
  expect(history.undo(() => "after")).toBe("before");
});

test("a step that could not be done waits where it was, and leaves nothing to redo", () => {
  const history = new EditHistory<string>();
  let state = { canUndo: false, canRedo: false };
  history.state.subscribe((next) => { state = next; });
  history.record("older", true);
  history.record("refused", true);
  const target = history.undo(() => "counterpart")!;
  history.putBack("undo", target, "counterpart");
  expect(state).toEqual({ canUndo: true, canRedo: false });
  // The same key tries the same step again; the one before it was not touched.
  expect(history.undo(() => "done")).toBe("refused");
  expect(history.undo(() => "done")).toBe("older");
});

test("a step done half-way keeps both halves: the rest to undo, what was done to redo", () => {
  const history = new EditHistory<string>();
  history.record("both", true);
  history.undo(() => "first half, back");
  history.putBack("undo", "second half");
  expect(history.redo(() => "first half")).toBe("first half, back");
  expect(history.undo(() => "x")).toBe("first half");
  expect(history.undo(() => "x")).toBe("second half");
});

test("a redo that could not be done waits too", () => {
  const history = new EditHistory<string>();
  history.record("before", true);
  history.undo(() => "after");
  history.putBack("redo", history.redo(() => "counterpart")!, "counterpart");
  expect(history.undo(() => "x")).toBeUndefined();
  expect(history.redo(() => "before")).toBe("after");
});

test("an earlier design goes back with the content's own copy of a builder design, and only then says so", () => {
  const earlier = { layoutStyle: "layers-reel", layerDoc: { layers: [] } };
  expect(takenBack(earlier)).toEqual({ ...earlier, restoreLayerDoc: true } as any);
  expect(earlier).toEqual({ layoutStyle: "layers-reel", layerDoc: { layers: [] } });
  expect(takenBack({ layoutStyle: "classic-white" })).toEqual({ layoutStyle: "classic-white" });
});
