<script lang="ts">
  import Icon from "./Icon.svelte";
  import { cn } from "$lib/utils.js";

  /** The one way back: a small link above the title, named after where it goes (the editors keep their arrow). */
  let { href, label, class: className = "" }: { href: string; label: string; class?: string } = $props();
</script>

<!-- The area around it takes the tap: 44 px high on a phone without moving the title. -->
<a {href} data-testid="back-link" class={cn("text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 relative inline-flex w-fit items-center gap-1.5 rounded-sm text-sm font-medium no-underline outline-none after:absolute after:-inset-x-2 after:-inset-y-3 focus-visible:ring-[3px] md:after:-inset-y-1.5", className)}><Icon name="arrow-left" size={15} />{label}</a>
