<script lang="ts">
  import type { Snippet } from "svelte";
  import { bounded, numberText, parseNumber, stepDecimals } from "$lib/number-text";
  import { ui } from "$lib/ui-classes";

  /**
   * One size of the design (a text, the logo, the footer, a picture, a gap), the same in every
   * editor: the label, its number with the unit, and a slider. Drag for a quick look, or type the
   * exact number: it is taken on Enter or on leaving the field, ↑ and ↓ move it one step, Esc puts
   * it back. A typed number may lie between the slider's steps; past an end it stops at that end.
   * Leaving the field without a change writes nothing, so an old value the slider cannot reach stays.
   */
  let { label, value, min, max, step = 1, unit = "px", factor = 1, signed = false, name = "", hint = undefined, disabled = false, release = false, testid = undefined, class: klass = "", onchange, ...rest }: {
    label: string;
    /** As stored. */
    value: number;
    min: number;
    max: number;
    /** The slider's step, in stored units. */
    step?: number;
    /** "dtk" for seconds (a photo's length in Gabung video & foto), read aloud as "detik". */
    unit?: "px" | "%" | "" | "dtk";
    /** Shown = stored × factor (100 for a scale shown in percent). */
    factor?: number;
    /** A shift: "+12" and "−12". */
    signed?: boolean;
    /** What the controls are called for a screen reader, where the label alone is not enough ("Ukuran huruf Judul"). */
    name?: string;
    hint?: string | Snippet;
    disabled?: boolean;
    /** Take the slider on release instead of while it moves (a change that redraws a whole page). */
    release?: boolean;
    testid?: string;
    class?: string;
    onchange: (next: number) => void;
    [key: `data-${string}`]: unknown;
  } = $props();

  const uid = $props.id();
  const called = $derived(name || label);
  const decimals = $derived(factor === 1 ? stepDecimals(step) : 0);
  /** ↑ and ↓: the slider's step, a whole percent at least. */
  const nudge = $derived(factor === 1 ? step : Math.max(1, Math.round(step * factor)));
  const shown = $derived(numberText(value * factor, decimals, signed));
  /** What is being typed; null = the field shows the stored number. */
  let draft = $state<string | null>(null);

  const store = (amount: number) => bounded(amount / factor, min, max, stepDecimals(step));
  function put(amount: number) {
    const next = store(amount);
    if (next !== value) onchange(next);
  }
  function settle() {
    const typed = draft === null ? null : parseNumber(draft, decimals);
    // Only a number that differs from the one shown is a change: focusing and leaving writes nothing.
    const changed = typed !== null && numberText(typed, decimals, signed) !== shown;
    draft = null;
    if (changed) put(typed);
  }
  function key(event: KeyboardEvent) {
    if (event.key === "Enter") { event.preventDefault(); settle(); }
    else if (event.key === "Escape" && draft !== null) { event.preventDefault(); event.stopPropagation(); draft = null; }
    else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const from = (draft === null ? null : parseNumber(draft, decimals)) ?? value * factor;
      draft = null;
      put(from + (event.key === "ArrowUp" ? nudge : -nudge));
    }
  }
  const slid = (event: Event) => { const next = (event.currentTarget as HTMLInputElement).valueAsNumber; if (Number.isFinite(next) && next !== value) onchange(next); };
</script>

<div class="ins-label {klass}" {...rest} data-size-field>
  <span class="ins-label-row">
    <label for="{uid}-range">{label}</label>
    <span class="size-value" class:size-value--off={disabled}>
      <input
        type="text"
        inputmode={min < 0 ? "text" : "decimal"}
        autocomplete="off"
        data-setting
        aria-label="{called}, angka"
        style:width="{Math.max(2, (draft ?? shown).length) + 0.5}ch"
        {disabled}
        value={draft ?? shown}
        oninput={(event) => (draft = event.currentTarget.value)}
        onfocus={(event) => event.currentTarget.select()}
        onblur={settle}
        onkeydown={key}
      />{#if unit}<span aria-hidden="true">{unit}</span>{/if}
    </span>
  </span>
  <input
    id="{uid}-range"
    type="range"
    class={ui.range}
    {min}
    {max}
    {step}
    {disabled}
    {value}
    aria-label={called}
    aria-valuetext="{shown}{unit === 'dtk' ? ' detik' : unit}"
    data-testid={testid}
    oninput={release ? undefined : slid}
    onchange={slid}
  />
  {#if typeof hint === "string"}{#if hint}<span class={ui.hint}>{hint}</span>{/if}{:else if hint}{@render hint()}{/if}
</div>

<style>
  .size-value { display: inline-flex; align-items: baseline; gap: .125rem; padding: .0625rem .5rem; border: 1px solid var(--input); border-radius: .5rem; background: var(--background); color: var(--foreground); font-size: .75rem; font-weight: 500; font-variant-numeric: tabular-nums; cursor: text; }
  .size-value:hover { border-color: var(--muted-foreground); }
  .size-value:focus-within { border-color: var(--ring); outline: 2px solid color-mix(in oklab, var(--ring) 40%, transparent); }
  .size-value--off { opacity: .5; }
  .size-value input { min-width: 0; max-width: 4rem; padding: 0; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; text-align: right; }
  /* Touch: a taller target, and 16px so iOS does not zoom in on focus. */
  @media (max-width: 767.98px) {
    .size-value { align-items: center; min-height: 2.25rem; padding-inline: .625rem; font-size: 1rem; }
    .size-value input { max-width: 5rem; }
  }
</style>
