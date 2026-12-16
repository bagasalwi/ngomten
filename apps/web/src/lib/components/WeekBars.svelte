<script lang="ts">
  import { page } from "$app/stores";
  import { DEFAULT_TIME_ZONE } from "@ngomten/shared/src/timezone";

  /**
   * One series over a few weeks as thin bars (the dashboard's "Render per minggu"): neutral ink,
   * the current week in full ink, a tooltip per bar, and the same numbers as a list for screen
   * readers. Not a chart to compare series on: one measure, one axis, no colour.
   */
  let { weeks, unit = "render" }: { weeks: Array<{ start: string | Date; count: number }>; unit?: string } = $props();

  const max = $derived(Math.max(1, ...weeks.map((week) => week.count)));
  const timeZone = $derived(String($page.data?.timeZone || DEFAULT_TIME_ZONE));
  const day = (value: string | Date) => new Date(value).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone });
  const label = (week: { start: string | Date; count: number }, index: number) => `${index === weeks.length - 1 ? "Minggu ini" : `Minggu ${day(week.start)}`}: ${week.count} ${unit}`;
  let hovered = $state(-1);
</script>

<div class="grid gap-1.5">
  <div class="relative flex h-20 items-end gap-[2px]" role="img" aria-label={weeks.map(label).join(", ")}>
    {#each weeks as week, index (index)}
      <button type="button" tabindex="-1" class="group/bar relative flex h-full min-w-0 flex-1 items-end outline-none" title={label(week, index)}
        onpointerenter={() => (hovered = index)} onpointerleave={() => (hovered = -1)} onfocus={() => (hovered = index)} onblur={() => (hovered = -1)}>
        <span class={["block w-full rounded-t-[4px] transition-colors", week.count === 0 ? "bg-border" : index === weeks.length - 1 ? "bg-foreground" : "bg-foreground/25 group-hover/bar:bg-foreground/45"]}
          style:height={week.count === 0 ? "2px" : `${Math.max(6, (week.count / max) * 100)}%`}></span>
      </button>
    {/each}
    {#if hovered >= 0}
      <span class="bg-popover text-popover-foreground pointer-events-none absolute -top-1 left-1/2 z-10 -translate-x-1/2 -translate-y-full rounded-md border px-2 py-1 text-xs whitespace-nowrap shadow-sm">{label(weeks[hovered], hovered)}</span>
    {/if}
  </div>
  <div class="text-muted-foreground flex justify-between text-[0.6875rem] tabular-nums" aria-hidden="true">
    <span>{weeks.length ? day(weeks[0].start) : ""}</span><span>minggu ini</span>
  </div>
</div>
