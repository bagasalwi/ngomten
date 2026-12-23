<script lang="ts">
  import type { Snippet } from "svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import Icon from "./Icon.svelte";

  /**
   * What can be done with the ticked items of a list (Konten, Aset): a line above the list on a
   * computer, on a phone a bar in thumb reach, over the bottom nav. "×" lets go of all of them.
   */
  let { count, empty, label, onclose, children, ...rest }: {
    count: number;
    /** Said while nothing is ticked yet: "Pilih konten". */
    empty: string;
    label: string;
    onclose: () => void;
    children: Snippet;
    [attribute: `data-${string}`]: string | undefined;
  } = $props();
</script>

<div class="max-md:bg-background md:bg-muted/60 flex items-center gap-2 text-sm max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-40 max-md:min-h-15.5 max-md:border-t max-md:px-3 max-md:pt-2 max-md:pb-[max(0.5rem,env(safe-area-inset-bottom))] md:min-h-11 md:rounded-xl md:border md:px-3 md:py-1.5" role="toolbar" aria-label={label} {...rest}>
  <Button variant="ghost" size="icon-sm" onclick={onclose} aria-label="Batalkan pilihan" title="Batalkan pilihan"><Icon name="close" size={16} /></Button>
  <span class="font-medium tabular-nums" aria-live="polite">{count ? `${count} dipilih` : empty}</span>
  {#if count}<span class="ms-auto flex items-center gap-2">{@render children()}</span>{/if}
</div>
