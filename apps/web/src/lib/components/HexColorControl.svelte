<script lang="ts">
  import { createEventDispatcher, untrack } from "svelte";
  import { Input } from "$lib/components/ui/input/index.js";

  let { label, value = "#000000", hexLabel = "" }: { label: string; value?: string; hexLabel?: string } = $props();
  const dispatch = createEventDispatcher<{ change: string }>();

  // The typed hex, kept while it is incomplete; a new value from outside replaces it.
  let draft = $state(untrack(() => value));
  let invalid = $state(false);
  $effect.pre(() => {
    const next = value;
    untrack(() => { draft = next; invalid = false; });
  });

  function update(next: string, validate = false) {
    draft = next;
    const match = /^#?([0-9a-f]{6})$/i.exec(next.trim());
    if (match) {
      const color = `#${match[1].toUpperCase()}`;
      invalid = false;
      draft = color;
      if (color !== value.toUpperCase()) dispatch("change", color);
    } else {
      invalid = validate;
    }
  }
</script>

<!-- Same label as every other panel field (.ins-label). -->
<div class="ins-label min-w-0">
  <span>{label}</span>
  <div class="flex min-w-0">
    <!-- A fixed square swatch; the hex field takes the rest of the row. -->
    <input type="color" aria-label={label} {value} oninput={(e) => update(e.currentTarget.value)}
      class="border-input h-9 w-11 shrink-0 cursor-pointer rounded-l-md border bg-transparent p-1" />
    <Input aria-label={hexLabel || `Kode ${label.toLowerCase()}`} aria-invalid={invalid} value={draft} placeholder="#A51D2D" spellcheck={false} autocomplete="off" autocapitalize="off"
      oninput={(e) => update(e.currentTarget.value)} onblur={() => update(draft, true)} class="-ml-px min-w-0 rounded-l-none font-mono" />
  </div>
  {#if invalid}<p class="text-destructive text-xs" role="alert">Gunakan 6 digit HEX, misalnya #A51D2D.</p>{/if}
</div>
