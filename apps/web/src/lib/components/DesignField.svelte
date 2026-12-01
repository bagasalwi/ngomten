<script lang="ts" module>
  /** A design field as the reel templates define it (REELS_CARD_FIELDS, HIGHLIGHT_FIELDS, MUSIC_*, REELS_DESIGN_FIELDS). */
  export interface DesignFieldSpec {
    key: string;
    label: string;
    type: string;
    min?: number;
    max?: number;
    step?: number;
    options?: string[];
    optionLabels?: string[];
    /** Valid values the list does not offer (set by a brand kit): the one in use is shown and kept. */
    otherLabels?: Record<string, string>;
  }
  /** Text sizes, scales and the logo's size get a slider with the value beside the label; other numbers a number field. */
  export const isSliderField = (field: { type: string; key: string }) => field.type === "number" && /(Size|Scale)$|^logo(Width|Height)$/.test(field.key);
</script>

<script lang="ts">
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  import HexColorControl from "./HexColorControl.svelte";

  /**
   * One control of a reel template's design, the same in every template: a checkbox, a select, a
   * colour (HexColorControl), a slider for sizes, a number field for the rest. Rendered inside a
   * 12-column grid; it brings its own column span.
   */
  let { field, value, onchange }: { field: DesignFieldSpec; value: any; onchange: (next: unknown) => void } = $props();

  // The stored values stay left/center/right (the renderer reads them); people read Indonesian.
  const OPTION_LABELS: Record<string, string> = { left: "Kiri", center: "Tengah", right: "Kanan" };
  const slider = $derived(isSliderField(field));
  const shown = $derived(/Scale$/.test(field.key) ? `${Number(value).toFixed(2)}×` : `${value}px`);
  const inRange = (n: number) => Number.isFinite(n) && (field.min === undefined || n >= field.min) && (field.max === undefined || n <= field.max);
  /** While typing, only a value the design accepts is taken: an emptied or out-of-range field would stop the autosave. */
  function typed(event: Event) {
    const n = (event.currentTarget as HTMLInputElement).valueAsNumber;
    if (inRange(n)) onchange(n);
  }
  /** Leaving the field: the number is brought into its range, and the field shows what was stored. */
  function settled(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const n = input.valueAsNumber;
    if (!Number.isFinite(n)) { input.value = String(value); return; }
    const next = Math.min(field.max ?? n, Math.max(field.min ?? n, n));
    if (next !== n) input.value = String(next);
    if (next !== value) onchange(next);
  }
</script>

<div class={field.type === "checkbox" || slider ? "col-span-12" : field.type === "color" ? "col-span-12 sm:col-span-6" : "col-span-6"}>
  {#if field.type === "checkbox"}
    <label class="ins-check"><input type="checkbox" checked={value} onchange={(e) => onchange(e.currentTarget.checked)} />{field.label}</label>
  {:else if field.type === "select"}
    <label class="ins-label">{field.label}<select class={ui.select} {value} onchange={(e) => onchange(e.currentTarget.value)}>{#each field.options || [] as option, i}<option value={option}>{field.optionLabels?.[i] ?? OPTION_LABELS[option] ?? option}</option>{/each}{#if typeof value === "string" && value && !(field.options || []).includes(value)}<option {value}>{field.otherLabels?.[value] ?? value}</option>{/if}</select></label>
  {:else if field.type === "color"}
    <HexColorControl label={field.label} {value} on:change={(e) => onchange(e.detail)} />
  {:else if slider}
    <label class="ins-label">
      <span class="ins-label-row"><span>{field.label.replace(/ \(px\)$/, "")}</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{shown}</span></span>
      <input type="range" class={ui.range} min={field.min} max={field.max} step={field.step} {value} aria-valuetext={shown} oninput={typed} />
    </label>
  {:else}
    <label class="ins-label">{field.label}<input type="number" class={ui.input} min={field.min} max={field.max} step={field.step} {value} oninput={typed} onchange={settled} /></label>
  {/if}
</div>
