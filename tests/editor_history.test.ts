import { expect, test } from "bun:test";
import { EditHistory } from "../apps/web/src/lib/editor-history";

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
