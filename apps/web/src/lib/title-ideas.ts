/**
 * The editors' "Saran AI" for Judul (TitleField `ideas`): three alternative titles for an output,
 * from /api/outputs/[id]/title-ideas. `emphasis` says whether the field marks a **kata**.
 */
export function titleIdeasFor(outputId: string | null | undefined, rules: { maxLength?: number; emphasis?: boolean } = {}) {
  if (!outputId) return undefined;
  return async (current: string): Promise<{ titles: string[]; message?: string }> => {
    const response = await fetch(`/api/outputs/${outputId}/title-ideas`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ current, ...rules }),
    });
    const body = await response.json().catch(() => ({}));
    return { titles: Array.isArray(body.titles) ? body.titles : [], message: body.message || body.error || (response.ok ? "" : "Saran judul gagal dimuat.") };
  };
}
