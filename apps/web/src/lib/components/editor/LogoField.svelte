<script lang="ts">
  import type { Snippet } from "svelte";
  import { SIDES, type PartChoice, type PartSize } from "$lib/brand-parts";
  import { ui } from "$lib/ui-classes";
  import BrandUpload from "./BrandUpload.svelte";
  import SizeField from "./SizeField.svelte";

  /**
   * The logo of a design, the same block in every editor: which logo ("Tanpa logo" hides it, the
   * only way to), an own file where the design draws one, the size in percent of the design's own
   * size, and the side. A part the design does not read is not passed, so it is not shown.
   */
  let { choices, choice, onchoice, url = "", onurl = undefined, size = undefined, onsize = undefined, position = undefined, onposition = undefined, children = undefined }: {
    choices: PartChoice[];
    choice: string;
    onchoice: (value: string) => void;
    /** The own logo ("Unggah logo sendiri"). */
    url?: string;
    onurl?: (url: string) => void;
    size?: PartSize;
    onsize?: (next: number) => void;
    /** "" = none of the three (moved by hand). */
    position?: string;
    onposition?: (side: string) => void;
    /** What only this design has (a hint, the carousel icon). */
    children?: Snippet;
  } = $props();
  const uid = $props.id();
</script>

<div class="grid gap-3" data-logo-field>
  <label class="ins-label">Pilihan logo
    <select class={ui.select} value={choice} onchange={(event) => onchoice(event.currentTarget.value)}>
      {#each choices as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
    </select>
  </label>
  {#if choice === "custom" && onurl}<BrandUpload kind="logo" {url} onchange={onurl} />{/if}
  {#if choice !== "none"}
    {#if size && onsize}<SizeField label="Ukuran logo" value={size.value} min={size.min} max={size.max} step={size.step} factor={size.factor} unit="%" onchange={onsize} />{/if}
    {#if position !== undefined && onposition}
      <div class="ins-label">
        <span id="{uid}-side">Posisi logo</span>
        <div class="seg" role="group" aria-labelledby="{uid}-side">
          {#each SIDES as side (side.value)}<button type="button" aria-pressed={position === side.value} onclick={() => onposition(side.value)}>{side.label}</button>{/each}
        </div>
      </div>
    {/if}
  {/if}
  {@render children?.()}
</div>
