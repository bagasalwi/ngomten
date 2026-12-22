/** The workspace's saved title styles (Gaya tersimpan) as every open panel shows them: one list, one save. */
import { get, writable } from "svelte/store";
import { normalizeTextStyles, type TextStyle } from "./text-styles";

export const savedTextStyles = writable<TextStyle[]>([]);
let loading: Promise<void> | null = null;

/** Reads the list; panels that open together share one request. */
export function loadTextStyles(): Promise<void> {
  loading ??= fetch("/api/text-styles")
    .then(async (res) => { if (res.ok) savedTextStyles.set(normalizeTextStyles(await res.json())); })
    .catch(() => undefined)
    .finally(() => { loading = null; });
  return loading;
}

/** Shows the new list at once and saves it; back to the previous one (and false) when saving fails. */
export async function storeTextStyles(next: TextStyle[]): Promise<boolean> {
  const previous = get(savedTextStyles);
  savedTextStyles.set(next);
  try {
    const res = await fetch("/api/text-styles", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ styles: next }) });
    if (!res.ok) throw new Error();
    savedTextStyles.set(normalizeTextStyles(await res.json()));
    return true;
  } catch {
    savedTextStyles.set(previous);
    return false;
  }
}
