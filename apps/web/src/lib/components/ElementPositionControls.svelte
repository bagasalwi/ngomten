<script lang="ts">
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { ui } from "$lib/ui-classes";
  import Icon from "./Icon.svelte";
  import { createEventDispatcher } from "svelte";
  import { ELEMENT_OFFSET_LABELS, elementOffset, type ElementOffsetPart } from "@mokusocial/template-engine";

  /**
   * Where each element of a design that draws its own look sits (clean, Mokultur kit): one row per
   * element, under that element's rail task, with left/right and up/down in export pixels from its
   * place in the template (style.elementOffsets).
   */
  export let value: Record<string, any> = {};
  export let parts: { part: ElementOffsetPart; task: string; label?: string }[] = [];
  /** Canvas height in export px (1350 for 4:5, 1440 for 3:4, 1920 for 9:16). */
  export let height = 1350;
  const dispatch = createEventDispatcher<{ change: Record<string, any> }>();

  function place(part: ElementOffsetPart, point: { x: number; y: number }) {
    const offsets = { ...(value.elementOffsets || {}) };
    if (point.x === 0 && point.y === 0) delete offsets[part];
    else offsets[part] = point;
    const style = { ...value, elementOffsets: offsets };
    if (!Object.keys(offsets).length) delete style.elementOffsets;
    dispatch("change", style);
  }
  const set = (part: ElementOffsetPart, axis: "x" | "y", next: number) => place(part, { ...elementOffset(value, part), [axis]: Math.round(next) });
  // Even, so the slider (step 2) lands on round numbers.
  $: yLimit = Math.round(height / 4) * 2;
</script>

{#each parts as { part, task, label } (part)}
  {@const at = elementOffset(value, part)}
  <div class="ins-label pos" data-task={task} data-task-adv>
    <span class="ins-label-row">
      <span>Geser {(label || ELEMENT_OFFSET_LABELS[part]).toLowerCase()}</span>
      {#if at.x || at.y}
        <button type="button" class={buttonVariants({ variant: "ghost", size: "sm", class: "h-7 px-2" })} on:click={() => place(part, { x: 0, y: 0 })} aria-label={`Kembalikan posisi ${label || ELEMENT_OFFSET_LABELS[part]}`}><Icon name="refresh" size={12} />Reset</button>
      {/if}
    </span>
    <label class="pos-row"><span class="pos-axis">Kiri–kanan</span>
      <input type="range" class={ui.range} min="-540" max="540" step="2" value={at.x} aria-label={`Geser ${label || ELEMENT_OFFSET_LABELS[part]} ke kiri atau kanan`} on:change={(e) => set(part, "x", Number(e.currentTarget.value))} />
      <span class={badgeVariants({ variant: "secondary", class: "tabular-nums pos-value" })}>{at.x > 0 ? "+" : ""}{at.x}</span>
    </label>
    <label class="pos-row"><span class="pos-axis">Atas–bawah</span>
      <input type="range" class={ui.range} min={-yLimit} max={yLimit} step="2" value={at.y} aria-label={`Geser ${label || ELEMENT_OFFSET_LABELS[part]} ke atas atau bawah`} on:change={(e) => set(part, "y", Number(e.currentTarget.value))} />
      <span class={badgeVariants({ variant: "secondary", class: "tabular-nums pos-value" })}>{at.y > 0 ? "+" : ""}{at.y}</span>
    </label>
  </div>
{/each}

<style>
  .pos { gap: .35rem; }
  .pos-row { display: grid; grid-template-columns: 5.5rem minmax(0, 1fr) 3.25rem; align-items: center; gap: .5rem; font-weight: 500; }
  .pos-axis { font-size: .75rem; color: var(--muted-foreground); }
  :global(.pos-value) { justify-content: center; }
</style>
