<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { SORT_OPTIONS } from "$lib/content-filters";

  /** "⋯" of the Konten page: what is set now and then. Order, table or grid, ticking several on a phone, Tempat sampah. */
  let { sort, view, trash = false, onsort, onview, onpick, class: className = "" }: {
    sort: string; view: "table" | "grid"; trash?: boolean;
    onsort: (sort: string) => void; onview: (view: "table" | "grid") => void;
    /** Phones: show the tick boxes. */
    onpick: () => void;
    class?: string;
  } = $props();
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", size: "icon", class: className })} aria-label="Opsi halaman Konten" title="Urutan, tampilan, Tempat sampah" data-testid="page-menu">
    <Icon name="more" size={16} />
  </DropdownMenu.Trigger>
  <DropdownMenu.Content align="end" class="w-56">
    <DropdownMenu.Item class="md:hidden" onSelect={onpick} data-testid="pick-several"><Icon name="check-circle" />Pilih beberapa</DropdownMenu.Item>
    <DropdownMenu.Separator class="md:hidden" />
    <DropdownMenu.Label>Urutkan</DropdownMenu.Label>
    <DropdownMenu.RadioGroup value={sort} onValueChange={onsort}>
      {#each SORT_OPTIONS as option (option.key)}<DropdownMenu.RadioItem closeOnSelect value={option.key}>{option.label}</DropdownMenu.RadioItem>{/each}
    </DropdownMenu.RadioGroup>
    <DropdownMenu.Separator />
    <DropdownMenu.Label>Tampilan</DropdownMenu.Label>
    <DropdownMenu.RadioGroup value={view} onValueChange={(value) => onview(value === "grid" ? "grid" : "table")}>
      <DropdownMenu.RadioItem closeOnSelect value="table">Daftar</DropdownMenu.RadioItem>
      <DropdownMenu.RadioItem closeOnSelect value="grid">Grid</DropdownMenu.RadioItem>
    </DropdownMenu.RadioGroup>
    {#if !trash}
      <DropdownMenu.Separator />
      <DropdownMenu.Item>{#snippet child({ props })}<a {...props} href="/content?trash=1" data-testid="open-trash"><Icon name="trash" />Tempat sampah</a>{/snippet}</DropdownMenu.Item>
    {/if}
  </DropdownMenu.Content>
</DropdownMenu.Root>
