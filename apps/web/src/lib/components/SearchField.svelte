<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Kbd } from "$lib/components/ui/kbd/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { cn } from "$lib/utils.js";

  /** The search of a list page: icon, clear button, and with `slash` the "/" that jumps to it. The page decides when to search. */
  let { id, label, placeholder, value = $bindable(""), ref = $bindable(null), slash = false, onsearch, class: className = "" }: {
    id: string; label: string; placeholder: string; value?: string; ref?: HTMLInputElement | null; slash?: boolean; onsearch: () => void; class?: string;
  } = $props();
</script>

<div class={cn("relative min-w-0", className)}>
  <Label class="sr-only" for={id}>{label}</Label>
  <Icon name="search" size={16} class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2" />
  <Input {id} bind:ref type="search" bind:value oninput={onsearch} {placeholder} aria-keyshortcuts={slash ? "/" : undefined} autocomplete="off" class="bg-background h-9 pr-10 pl-8 [&::-webkit-search-cancel-button]:hidden" />
  {#if value}
    <Button variant="ghost" size="icon-sm" class="text-muted-foreground absolute top-1/2 right-1 -translate-y-1/2" onclick={() => { value = ""; onsearch(); ref?.focus(); }} aria-label="Hapus pencarian"><Icon name="close" size={14} /></Button>
  {:else if slash}
    <Kbd class="absolute top-1/2 right-2.5 -translate-y-1/2 max-md:hidden" aria-hidden="true">/</Kbd>
  {/if}
</div>
