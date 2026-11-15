import { expect, test } from "bun:test";
import { onCentreLine, pressStart, pressTravel } from "../apps/web/src/lib/press-drag";

/** A stage drawn at a third of its export width, as the editor previews are. */
const stage = { getBoundingClientRect: () => ({ width: 360 }) };
const down = (over: Record<string, unknown> = {}) => {
  const seen = { captured: -1, prevented: false };
  const event = { pointerId: 7, clientX: 100, clientY: 200, currentTarget: { setPointerCapture: (id: number) => { seen.captured = id; } }, preventDefault: () => { seen.prevented = true; }, ...over };
  return { event, seen };
};

test("a press keeps its own data, the pointer and the scale from screen to export pixels", () => {
  const { event, seen } = down();
  const press = pressStart(event, stage, { kind: "card", from: { cardX: 12 } });
  expect(press.kind).toBe("card");
  expect(press.from).toEqual({ cardX: 12 });
  expect(press.scale).toBe(3);
  expect(press.moved).toBe(false);
  expect(seen).toEqual({ captured: 7, prevented: true });
});

test("a press on a stage that is not 1080 wide uses that width", () => {
  const press = pressStart(down().event, { getBoundingClientRect: () => ({ width: 300 }) }, {}, 1200);
  expect(press.scale).toBe(4);
});

test("a press is a click until the pointer has travelled four export pixels", () => {
  const press = pressStart(down().event, stage, {});
  expect(pressTravel(press, { pointerId: 7, clientX: 101, clientY: 200 })).toBeNull();
  expect(press.moved).toBe(false);
  expect(pressTravel(press, { pointerId: 7, clientX: 102, clientY: 200 })).toEqual({ dx: 6, dy: 0 });
  expect(press.moved).toBe(true);
});

test("once a press has become a drag it stays one, even back at the start", () => {
  const press = pressStart(down().event, stage, {});
  pressTravel(press, { pointerId: 7, clientX: 110, clientY: 190 });
  expect(pressTravel(press, { pointerId: 7, clientX: 100, clientY: 200 })).toEqual({ dx: 0, dy: 0 });
});

test("another pointer, or no press at all, moves nothing", () => {
  const press = pressStart(down().event, stage, {});
  expect(pressTravel(press, { pointerId: 8, clientX: 300, clientY: 300 })).toBeNull();
  expect(press.moved).toBe(false);
  expect(pressTravel(null, { pointerId: 7, clientX: 300, clientY: 300 })).toBeNull();
});

test("the centre guide shows only for a box whose middle is on the centre line", () => {
  expect(onCentreLine({ left: 340, top: 0, width: 400, height: 10 })).toBe(true);
  expect(onCentreLine({ left: 340.6, top: 0, width: 399, height: 10 })).toBe(true); // rounded positions
  expect(onCentreLine({ left: 344, top: 0, width: 400, height: 10 })).toBe(false);
  expect(onCentreLine(null)).toBe(false);
  expect(onCentreLine({ left: 400, top: 0, width: 400, height: 10 }, 1200)).toBe(true);
});
