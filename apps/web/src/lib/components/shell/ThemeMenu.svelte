<script lang="ts">
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import ThemeIcon from "./ThemeIcon.svelte";
  import ThemeRadio from "./ThemeRadio.svelte";
</script>

<!-- Phone app bar: light / dark / system. On wider screens the choice sits in the user menu. -->
<DropdownMenu.Root>
  <DropdownMenu.Trigger class={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Tema" title="Tema">
    <ThemeIcon size={18} />
  </DropdownMenu.Trigger>
  <DropdownMenu.Content class="min-w-40" align="end">
    <DropdownMenu.Label class="text-muted-foreground text-xs font-normal">Tema</DropdownMenu.Label>
    <ThemeRadio />
  </DropdownMenu.Content>
</DropdownMenu.Root>
