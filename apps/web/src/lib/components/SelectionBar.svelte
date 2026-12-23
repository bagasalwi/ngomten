<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import Icon from "./Icon.svelte";
  /**
   * Size bar for the selected element: −, value, +, an optional hint, Selesai. A row under the
   * preview; where the editor's tools float beside the canvas (data-preview-aside, read by
   * ScaledPreview and placed by StudioShell) it floats there too, so selecting never resizes the canvas.
   */
  export let label: string;
  export let value: string;
  export let atMin = false;
  export let atMax = false;
  export let hint = "";
  export let onStep: (direction: 1 | -1) => void;
  export let onDone: () => void;
</script>

<div class="sel-bar" data-preview-aside role="toolbar" aria-label={`Ukuran ${label.toLowerCase()}`}>
  <span class="sel-bar__name">{label}</span>
  <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" aria-label={`Perkecil ${label.toLowerCase()}`} disabled={atMin} on:click={() => onStep(-1)}><Icon name="minus" size={14} /></button>
  <output class="sel-bar__value tabular-nums" aria-live="polite">{value}</output>
  <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" aria-label={`Perbesar ${label.toLowerCase()}`} disabled={atMax} on:click={() => onStep(1)}><Icon name="plus" size={14} /></button>
  {#if hint}<span class="sel-bar__hint">{hint}</span>{/if}
  <button type="button" class={buttonVariants({ variant: "ghost", size: "sm", class: "ms-auto" })} on:click={onDone}>Selesai</button>
</div>

<style>
  .sel-bar { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; padding: .5rem .75rem; border: 1px solid var(--border); border-radius: calc(var(--radius) * 1.4); background: var(--card); }
  .sel-bar__name { font-size: .8125rem; font-weight: 700; }
  .sel-bar__value { min-width: 4.25rem; text-align: center; font-size: .8125rem; font-weight: 600; }
  .sel-bar__hint { color: var(--muted-foreground); font-size: .75rem; }
  /* Phones: −, + and Selesai are the resize controls, so they get full 44px tap targets. */
  @media (max-width: 767px) { .sel-bar button { min-height: 2.75rem; min-width: 2.75rem; justify-content: center; } }
</style>
