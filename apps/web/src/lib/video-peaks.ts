/** A video's audio peaks for the timeline's wave (0–1 per `step` seconds); null: no wave to draw. */
export interface VideoPeaks { peaks: number[]; step: number }

const known = new Map<string, Promise<VideoPeaks | null>>();

/** Fetched once per video and kept while the page is open; a failed read is tried again next time. */
export function videoPeaks(contentId: string, assetId: string): Promise<VideoPeaks | null> {
  const key = `${contentId}/${assetId}`;
  let found = known.get(key);
  if (!found) {
    found = fetch(`/api/content/${encodeURIComponent(contentId)}/assets/${encodeURIComponent(assetId)}/waveform`)
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const body = await res.json();
        return Array.isArray(body?.peaks) ? { peaks: body.peaks as number[], step: Number(body.step) > 0 ? Number(body.step) : 0.05 } : null;
      })
      .catch(() => { known.delete(key); return null; });
    known.set(key, found);
  }
  return found;
}
