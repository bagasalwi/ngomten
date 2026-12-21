/** Buat post → Konten: renders without a published post first (stable), filtered by title or design name. */
export function orderForPosting<T extends { title: string; name?: string; posted: boolean }>(outputs: T[], query: string): T[] {
  const words = query.trim().toLowerCase();
  const matching = words ? outputs.filter((output) => `${output.title} ${output.name || ""}`.toLowerCase().includes(words)) : outputs;
  return [...matching.filter((output) => !output.posted), ...matching.filter((output) => output.posted)];
}
