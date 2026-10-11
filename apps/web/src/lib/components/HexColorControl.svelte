<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  export let label: string;
  export let value = '#000000';
  export let hexLabel = '';
  const dispatch = createEventDispatcher<{change:string}>();
  let draft = value;
  let previousValue = value;
  let invalid = false;
  $: if (value !== previousValue) {
    draft = value;
    previousValue = value;
    invalid = false;
  }
  function update(next: string, validate = false) {
    draft = next;
    const match = /^#?([0-9a-f]{6})$/i.exec(next.trim());
    if (match) {
      const color = `#${match[1].toUpperCase()}`;
      invalid = false;
      draft = color;
      if (color !== value.toUpperCase()) dispatch('change', color);
    } else {
      invalid = validate;
    }
  }
</script>

<div class="min-w-0">
  <span class="form-label">{label}</span>
  <div class="input-group">
    <input type="color" aria-label={label} {value} on:input={e => update(e.currentTarget.value)} class="form-control form-control-color flex-grow-0" />
    <input type="text" aria-label={hexLabel || `Kode ${label.toLowerCase()}`} aria-invalid={invalid} class:is-invalid={invalid} value={draft} placeholder="#A51D2D" spellcheck={false} autocomplete="off" autocapitalize="off" on:input={e => update(e.currentTarget.value)} on:blur={() => update(draft,true)} class="form-control font-monospace" />
  </div>
  {#if invalid}<div class="invalid-feedback d-block" role="alert">Gunakan 6 digit HEX, misalnya #A51D2D.</div>{/if}
</div>

<style>
  .min-w-0 { min-width: 0; }
  /* Keep the swatch a fixed square; the hex field takes the rest of the row. */
  .input-group .form-control-color { flex: 0 0 2.75rem; width: 2.75rem; padding: .25rem; }
</style>
