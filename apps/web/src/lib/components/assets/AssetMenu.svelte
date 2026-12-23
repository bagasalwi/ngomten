<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import { buttonVariants } from "$lib/components/ui/button/index.js";

  /** "⋯" of the Aset page, as on Konten: ticking several on a phone, the order, and Tempat sampah. */
  let { sort, options, trashFiles = 0, trashHref, onsort, onpick, class: className = "" }: {
    sort: string; options: Array<{ key: string; label: string }>; trashFiles?: number; trashHref: string; onsort: (sort: string) => void;
    /** Phones: show the tick boxes. */
    onpick: () => void;
    class?: string;
  } = $props();
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", size: "icon", class: className })} aria-label="Opsi halaman Aset" title="Urutan, Tempat sampah" data-testid="page-menu">
    <Icon name="more" size={16} />
  </DropdownMenu.Trigger>
  <DropdownMenu.Content align="end" class="w-56">
    <DropdownMenu.Item class="md:hidden" onSelect={onpick} data-testid="pick-several"><Icon name="check-circle" />Pilih beberapa</DropdownMenu.Item>
    <DropdownMenu.Separator class="md:hidden" />
    <DropdownMenu.Label>Urutkan</DropdownMenu.Label>
    <DropdownMenu.RadioGroup value={sort} onValueChange={onsort}>
      {#each options as option (option.key)}<DropdownMenu.RadioItem closeOnSelect value={option.key}>{option.label}</DropdownMenu.RadioItem>{/each}
    </DropdownMenu.RadioGroup>
    <DropdownMenu.Separator />
    <DropdownMenu.Item>{#snippet child({ props })}<a {...props} href={trashHref} data-testid="open-trash"><Icon name="trash" />Tempat sampah{#if trashFiles}<span class="text-muted-foreground ms-auto text-xs tabular-nums">{trashFiles}</span>{/if}</a>{/snippet}</DropdownMenu.Item>
  </DropdownMenu.Content>
</DropdownMenu.Root>
