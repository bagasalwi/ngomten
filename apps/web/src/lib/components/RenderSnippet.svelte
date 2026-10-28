<script lang="ts">
  import type { Snippet } from "svelte";

  /** Renders a snippet inside a component that still uses <slot> (the two cannot share a component). */
  let { snippet }: { snippet: Snippet } = $props();
</script>

{@render snippet()}
