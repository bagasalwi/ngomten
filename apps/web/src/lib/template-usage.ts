/**
 * "Sering dipakai": the templates a workspace used most in the last TEMPLATE_USAGE_DAYS days come
 * first in every template picker (at most FREQUENT_MAX, each used at least FREQUENT_MIN_USES times);
 * the others keep the workspace's own order. Counts come from lib/server/template-usage.ts.
 */
export const TEMPLATE_USAGE_DAYS = 60;
export const FREQUENT_MIN_USES = 2;
export const FREQUENT_MAX = 4;

export type TemplateUsage = Record<string, number>;

/** The ids shown as "Sering dipakai", most used first. */
export function frequentTemplateIds(usage: TemplateUsage | null | undefined): string[] {
  return Object.entries(usage || {})
    .filter(([, count]) => count >= FREQUENT_MIN_USES)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, FREQUENT_MAX)
    .map(([id]) => id);
}

/** Frequent items first (most used first), then the rest in their given order. */
export function orderByUsage<T>(items: readonly T[], idOf: (item: T) => string | null | undefined, usage: TemplateUsage | null | undefined): T[] {
  const frequent = frequentTemplateIds(usage);
  if (!frequent.length) return [...items];
  const rank = (item: T) => { const index = frequent.indexOf(idOf(item) || ""); return index < 0 ? frequent.length : index; };
  return items.map((item, index) => ({ item, index })).sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index).map(({ item }) => item);
}
