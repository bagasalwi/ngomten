<script lang="ts">
  import BrandMark from "./BrandMark.svelte";

  /**
   * The Mokusocial logo: the mark, then the whole name in the serif semibold italic.
   * It follows the text colour (the mark's line stays Merah pena). `mark={false}` leaves the
   * mark out where it already stands beside the name.
   */
  let { class: className = "", mark = true }: { class?: string; mark?: boolean } = $props();
</script>

<span class="inline-flex items-center gap-[.38em] leading-none tracking-tight {className}">{#if mark}<BrandMark tight class="h-[.9em] w-auto shrink-0" />{/if}<span class="font-serif font-semibold italic">Mokusocial</span></span>
