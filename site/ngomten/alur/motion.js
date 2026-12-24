// Time and easing for the create-to-publish animation. Everything on screen is a function of the
// time alone, so the film can be scrubbed, reversed and photographed at any second.

/** The five steps, in seconds. `still` is the moment that shows the step best without motion. */
export const STEPS = [
  { id: "buat", from: 0, to: 4.8, still: 3 },
  { id: "caption", from: 4.8, to: 9.6, still: 9 },
  { id: "desain", from: 9.6, to: 15, still: 12.55 },
  { id: "render", from: 15, to: 19, still: 18.5 },
  { id: "tayang", from: 19, to: 24.6, still: 22.9 },
];
export const DURATION = STEPS[STEPS.length - 1].to;

export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a, b, p) => a + (b - a) * p;

export const linear = (p) => p;
/** Gravity: something let go above the desk. */
export const fall = (p) => p * p;
/** An arrival: fast, then a long settle. */
export const out = (p) => 1 - (1 - p) ** 4;
/** A move from rest to rest. */
export const move = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
/** A card put down with a little too much swing. */
export const swing = (p) => 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2;

/** 0 before `from`, 1 after `to`, eased between. */
export const ramp = (t, from, to, ease = move) => ease(clamp01((t - from) / (to - from)));
/** Up, stay, down: 1 between `a` and `b`, with `rise` and `sink` seconds at the ends. */
export const hold = (t, a, b, rise = 0.35, sink = 0.3) => Math.min(ramp(t, a, a + rise), 1 - ramp(t, b - sink, b));

/**
 * Keyframes: [[time, value, ease of the way there], …]. Values are numbers or arrays of numbers.
 * Before the first key the first value holds, after the last the last.
 */
export function keys(list) {
  return (t) => {
    if (t <= list[0][0]) return list[0][1];
    for (let i = 1; i < list.length; i++) {
      const [to, b, ease = move] = list[i];
      if (t >= to) continue;
      const [from, a] = list[i - 1];
      const p = ease((t - from) / (to - from));
      return Array.isArray(b) ? b.map((v, n) => lerp(a[n], v, p)) : lerp(a, b, p);
    }
    return list[list.length - 1][1];
  };
}

/** Index of the step that contains `t`. */
export function stepAt(t) {
  for (let i = STEPS.length - 1; i > 0; i--) if (t >= STEPS[i].from) return i;
  return 0;
}
