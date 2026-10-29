/**
 * Text sent to an AI provider must be well-formed UTF-16: a string cut in the middle of an emoji
 * (a search snippet, a tweet sliced to a length) keeps half a surrogate pair, JSON.stringify writes
 * it as a lone "\ud83d" escape, and strict JSON parsers (the kiro.rs gateway, serde) refuse the
 * whole request with 400 "unexpected end of hex escape". Lone halves are dropped.
 */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export const wellFormedText = (value: string): string => value.replace(LONE_SURROGATE, "");

/** JSON.stringify with every string well-formed: use for request bodies sent to AI providers. */
export const wellFormedJson = (value: unknown): string =>
  JSON.stringify(value, (_key, item) => (typeof item === "string" ? wellFormedText(item) : item));

/** The first `max` characters without cutting an emoji or other surrogate pair in half. */
export function sliceText(value: string, max: number): string {
  if (value.length <= max) return value;
  const code = value.charCodeAt(max - 1);
  return value.slice(0, code >= 0xd800 && code <= 0xdbff ? max - 1 : max);
}
