<script lang="ts">
  import { windowEnd, withEnd, withStart, withUntilEnd, type TimeWindow } from "$lib/time-window";
  import TimeField from "./editor/TimeField.svelte";

  /**
   * Mulai–Selesai for something that shows during part of the video (the card, the logo, an
   * insert, a builder reel's floating card): the start, the end, and "Sampai akhir video". The
   * same window as the clip on the timeline. A new start keeps the end; a new end keeps the start.
   */
  let { start, duration, fallback = 5, startTestId, checkboxClass = "", onchange }: {
    start: number;
    /** Seconds; null = to the video's end. */
    duration: number | null;
    /** The length an open end gets when "Sampai akhir video" is unticked. */
    fallback?: number;
    startTestId?: string;
    checkboxClass?: string;
    onchange: (next: TimeWindow) => void;
  } = $props();

  const current = $derived<TimeWindow>({ start, duration });
</script>

<div class="grid grid-cols-12 gap-x-2 gap-y-2" data-time-window>
  <div class="col-span-6"><TimeField label="Mulai" value={start} max={180} testid={startTestId} onchange={(seconds) => onchange(withStart(current, seconds))} /></div>
  <div class="col-span-6"><TimeField label="Selesai" value={windowEnd(current, fallback)} min={start + 0.1} max={180} disabled={duration === null} onchange={(seconds) => onchange(withEnd(current, seconds))} /></div>
  <label class="ins-check col-span-12"><input type="checkbox" class={checkboxClass || undefined} checked={duration === null} onchange={(e) => onchange(withUntilEnd(current, e.currentTarget.checked, fallback))} />Sampai akhir video</label>
</div>
