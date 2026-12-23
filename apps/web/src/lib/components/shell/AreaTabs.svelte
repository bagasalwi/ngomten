<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import LinkTabs from "$lib/components/LinkTabs.svelte";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import type { NavArea } from "$lib/navigation";

  /**
   * Pengaturan workspace and Admin aplikasi: one title with a tab for each page. Where seven tabs do
   * not fit (a phone, a tablet beside the open sidebar) they are one button that lists them all.
   */
  let { area, pathname }: { area: NavArea; pathname: string } = $props();
  const current = $derived(area.tabs.find((tab) => tab.href === pathname) ?? area.tabs[0]);
</script>

<div class="@container/area mb-4 grid gap-3 md:mb-6" data-testid="area-tabs">
  <h1 class="text-2xl font-semibold tracking-tight">{area.label}</h1>
  <LinkTabs label={area.label} class="@max-[48rem]/area:hidden" items={area.tabs.map((tab) => ({ href: tab.href, label: tab.label, active: tab.href === pathname }))} />
  <DropdownMenu.Root>
    <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", class: "w-full justify-start sm:w-72 @min-[48rem]/area:hidden" })} aria-label={`${area.label}: ${current.label}. Pilih bagian lain`} data-testid="area-switch">
      <Icon name={current.icon} size={16} />{current.label}<Icon name="chevron-down" size={16} class="text-muted-foreground ms-auto" />
    </DropdownMenu.Trigger>
    <DropdownMenu.Content align="start" class="w-(--bits-dropdown-menu-anchor-width) min-w-56">
      {#each area.tabs as tab (tab.href)}
        <DropdownMenu.Item>{#snippet child({ props })}<a {...props} href={tab.href} aria-current={tab.href === pathname ? "page" : undefined}><Icon name={tab.icon} />{tab.label}{#if tab.href === pathname}<Icon name="check" class="ms-auto" />{/if}</a>{/snippet}</DropdownMenu.Item>
      {/each}
    </DropdownMenu.Content>
  </DropdownMenu.Root>
</div>
