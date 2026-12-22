<script lang="ts">
  import { Button } from "$lib/components/ui/button/index.js";
  import { SCHEDULE_SHORTCUTS, scheduleIn } from "$lib/schedule-time";

  /** "+30 menit", "+1 jam", "+2 jam" beside a schedule field: fills it with that long from now. */
  let { zone, onpick }: { zone: string; onpick: (value: string) => void } = $props();
</script>

<div class="flex flex-wrap gap-1.5" role="group" aria-label="Jadwalkan dari sekarang">
  {#each SCHEDULE_SHORTCUTS as item (item.minutes)}
    <Button size="sm" variant="outline" type="button" class="tabular-nums max-md:h-11" title="{item.label} dari sekarang" onclick={() => onpick(scheduleIn(item.minutes, zone))}>{item.label}</Button>
  {/each}
</div>
