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

<div class="space-y-1 min-w-0">
  <span>{label}</span>
  <div class="flex min-w-0 gap-2">
    <input type="color" aria-label={label} {value} on:input={e => update(e.currentTarget.value)} class="h-11 w-12 shrink-0 rounded-lg border border-neutral-300 bg-white p-1 dark:border-white/20 dark:bg-[#0B0D11]" />
    <input type="text" aria-label={hexLabel || `Kode ${label.toLowerCase()}`} aria-invalid={invalid} value={draft} placeholder="#A51D2D" spellcheck={false} autocomplete="off" autocapitalize="off" on:input={e => update(e.currentTarget.value)} on:blur={() => update(draft,true)} class="min-h-11 min-w-0 w-full flex-1 rounded-lg border border-neutral-300 bg-white px-2 font-mono text-neutral-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white" />
  </div>
  {#if invalid}<p class="text-[11px] text-red-600 dark:text-red-400" role="alert">Gunakan 6 digit HEX, misalnya #A51D2D.</p>{/if}
</div>
