<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { ui } from "$lib/ui-classes";
  /**
   * The easy-mode fields of one template (EASY_FIELDS in template-engine), rendered in order.
   * Emits `change` with a patch ({ key: value }) and `focuspart` with the canvas element a field
   * edits; the parent writes the patch into the output config or slide and autosaves it.
   * Image fields are left to the parent through the "image" slot.
   */
  import { createEventDispatcher } from "svelte";
  import { easyFramingCurrent, easyFramingPatch, type EasyField } from "@mokusocial/template-engine";
  import { capitalizeWords } from "$lib/text";
  import Icon from "./Icon.svelte";
  import FactsListEditor from "./FactsListEditor.svelte";
  import TitleField from "./editor/TitleField.svelte";

  export let fields: readonly EasyField[] = [];
  /** Current values, keyed by `keyFor(field)`. */
  export let values: Record<string, any> = {};
  /** Where a field's value lives (slides map "headline" onto the slide type's key). */
  export let keyFor: (field: EasyField) => string = (field) => field.key;
  /** AI caption suggestions offered with "Pakai". */
  export let suggestions: { headline?: string; copyright?: string } = {};
  /** Resolved template defaults (workspace default + brand), for "Penuh" framing. */
  export let defaults: Record<string, any> = {};
  /** Unique id prefix when several forms share a page. */
  export let idPrefix = "easy";
  /** Per-field placeholder overrides, e.g. the signed-in user's name for the byline. */
  export let placeholders: Record<string, string> = {};
  export let disabled = false;

  const dispatch = createEventDispatcher<{ change: Record<string, any>; focuspart: string }>();
  const inputs: Record<string, HTMLInputElement | HTMLTextAreaElement> = {};

  const id = (field: EasyField) => `${idPrefix}-${field.key}`;
  // Values are passed in (not read from the closure) so the markup re-runs when they change.
  const text = (field: EasyField, current: Record<string, any>) => String(current[keyFor(field)] ?? "");
  const shown = (field: EasyField, current: Record<string, any>) => !field.toggleKey || (current[field.toggleKey] ?? field.toggleDefault ?? true) !== false;
  function set(field: EasyField, value: unknown) { dispatch("change", { [keyFor(field)]: value }); }

  function bold(field: EasyField) {
    const input = inputs[field.key];
    const value = text(field, values);
    const start = input?.selectionStart ?? value.length, end = input?.selectionEnd ?? value.length;
    set(field, start !== end ? `${value.slice(0, start)}**${value.slice(start, end)}**${value.slice(end)}` : `${value}${value ? " " : ""}**teks tebal**`);
    input?.focus();
  }
  function suggestionFor(field: EasyField, current: Record<string, any>, offered: typeof suggestions): string {
    const suggestion = field.suggest ? String(offered[field.suggest] || "").trim() : "";
    return suggestion && suggestion !== text(field, current).trim() ? suggestion : "";
  }
</script>

<div class="easy-fields">
  {#each fields as field (field.key)}
    {#if field.kind === "image"}
      <slot name="image" {field} />
    {:else if field.kind === "ranking"}
      <slot name="ranking" {field} />
    {:else if field.kind === "toggle"}
      <div class="easy-field easy-field--toggle">
        <label class="flex items-center gap-2 m-0" for={id(field)}>
          <input class="{ui.switch}" type="checkbox" role="switch" id={id(field)} {disabled}
            checked={(values[keyFor(field)] ?? field.toggleDefault ?? true) !== false} on:change={(event) => set(field, event.currentTarget.checked)} />
          <span class="text-sm">{field.label}</span>
        </label>
        {#if field.hint}<p class="easy-field__hint">{field.hint}</p>{/if}
      </div>
    {:else if field.kind === "facts"}
      <div class="easy-field" role="group" aria-labelledby={`${id(field)}-label`}>
        <span class="easy-field__label" id={`${id(field)}-label`}>{field.label}</span>
        {#if field.hint}<p class="easy-field__hint">{field.hint}</p>{/if}
        <FactsListEditor facts={values[keyFor(field)] || []} idPrefix={id(field)} {disabled} on:change={(event) => set(field, event.detail)} />
      </div>
    {:else if field.kind === "framing" && field.presets}
      {@const current = easyFramingCurrent(field.presets, values, defaults)}
      <div class="easy-field" on:focusin={() => field.part && dispatch("focuspart", field.part)}>
        <span class="easy-field__label" id={`${id(field)}-label`}>{field.label}</span>
        <div class="seg easy-seg" role="group" aria-labelledby={`${id(field)}-label`}>
          {#each field.presets as preset (preset.id)}
            <button type="button" aria-pressed={current === preset.id} title={preset.hint} {disabled} on:click={() => dispatch("change", easyFramingPatch(preset, defaults))}>{preset.label}</button>
          {/each}
        </div>
        <p class="easy-field__hint">{current ? "" : "Ukuran diatur sendiri di preview. "}{field.hint || ""}</p>
      </div>
    {:else if field.kind === "textarea" && field.bold && !field.toggleKey}
      <div class="easy-field" on:focusin={() => field.part && dispatch("focuspart", field.part)}>
        <TitleField id={id(field)} label={field.label} rows={field.rows || 3} value={text(field, values)} onChange={(next) => set(field, next)}
          maxLength={field.maxLength} placeholder={placeholders[field.key] || field.placeholder || ""} hint={field.hint || ""} suggestion={suggestionFor(field, values, suggestions)} {disabled} />
      </div>
    {:else}
      {@const value = text(field, values)}
      {@const suggestion = suggestionFor(field, values, suggestions)}
      <div class="easy-field" on:focusin={() => field.part && dispatch("focuspart", field.part)}>
        <div class="easy-field__head">
          <label class="easy-field__label" for={id(field)}>{field.label}</label>
          <span class="easy-field__tools">
            {#if field.toggleKey}
              <label class="flex items-center gap-2 m-0 easy-field__toggle">
                <input class="{ui.switch}" type="checkbox" role="switch" {disabled} checked={shown(field, values)} aria-label={`Tampilkan ${field.label.toLowerCase()}`}
                  on:change={(event) => field.toggleKey && dispatch("change", { [field.toggleKey]: event.currentTarget.checked })} />
                <span class="text-sm">Tampilkan</span>
              </label>
            {/if}
            {#if field.bold && shown(field, values)}
              <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" {disabled} title="Besarkan huruf awal setiap kata" aria-label="Besarkan huruf awal setiap kata" on:click={() => { const next = capitalizeWords(value); if (next !== value) set(field, next); }}>Aa</button>
              <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" {disabled} title="Tebalkan kata yang dipilih dengan **kata**" on:click={() => bold(field)}><strong>B</strong><span class="sr-only"> Tebalkan</span></button>
            {/if}
          </span>
        </div>
        {#if shown(field, values)}
          {#if field.kind === "textarea"}
            <textarea bind:this={inputs[field.key]} id={id(field)} class="{ui.textarea}" class:font-semibold={field.bold} rows={field.rows || 3} maxlength={field.maxLength} placeholder={placeholders[field.key] || field.placeholder} {disabled}
              aria-describedby={`${id(field)}-meta`} {value} on:input={(event) => set(field, event.currentTarget.value)}></textarea>
          {:else}
            <input bind:this={inputs[field.key]} id={id(field)} class="{ui.input}" type="text" maxlength={field.maxLength} placeholder={placeholders[field.key] || field.placeholder} {disabled}
              aria-describedby={`${id(field)}-meta`} {value} on:input={(event) => set(field, event.currentTarget.value)} />
          {/if}
          <div class="easy-field__meta" id={`${id(field)}-meta`}>
            <span class="easy-field__hint">{field.hint || ""}</span>
            {#if field.maxLength}<span class="easy-field__count tabular-nums" class:is-over={value.length > field.maxLength}>{value.length}/{field.maxLength}</span>{/if}
          </div>
          {#if suggestion}
            <button type="button" class={buttonVariants({ variant: "outline", class: "h-auto min-h-11 w-full justify-between py-2 text-start whitespace-normal ins-suggestion" })} {disabled} on:click={() => set(field, suggestion)}>
              <span><Icon name="sparkles" size={13} /> Saran AI: {suggestion}</span><strong>Pakai</strong>
            </button>
          {/if}
        {/if}
      </div>
    {/if}
  {/each}
</div>

<style>
  .easy-fields { display: grid; gap: 1.25rem; min-width: 0; }
  .easy-field { display: grid; gap: .4rem; min-width: 0; }
  .easy-field__head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; min-height: 2rem; }
  .easy-field__label { margin: 0; font-size: .875rem; font-weight: 700; }
  .easy-field__tools { display: inline-flex; flex-wrap: wrap; align-items: center; gap: .375rem; }
  .easy-field__tools :global(button) { min-width: 2.25rem; }
  .easy-field__toggle { display: inline-flex; align-items: center; gap: .35rem; min-height: 2rem; font-size: .75rem; font-weight: 600; }
  .easy-field__meta { display: flex; justify-content: space-between; gap: .75rem; }
  .easy-field__hint { margin: 0; color: var(--muted-foreground); font-size: .75rem; line-height: 1.45; }
  .easy-field__count { flex-shrink: 0; color: var(--muted-foreground); font-size: .75rem; }
  .easy-field__count.is-over { color: var(--destructive); font-weight: 700; }
  .easy-seg { grid-auto-columns: minmax(0, 1fr); }
  .easy-seg button { min-height: 2.75rem; }
  @media (max-width: 767px) { .easy-field__tools :global(button) { min-height: 2.75rem; min-width: 2.75rem; } }
</style>
