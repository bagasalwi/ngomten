<script lang="ts">
  import * as Sidebar from "$lib/components/ui/sidebar/index.js";
  import Icon from "$lib/components/Icon.svelte";

  /** Until the sidebar appears (768 px): the most used destinations in thumb reach; "Lainnya" opens the sidebar as a sheet. */
  let { items, isActive }: { items: Array<{ label: string; href: string; icon: string }>; isActive: (href: string) => boolean } = $props();

  const sidebar = Sidebar.useSidebar();
  const moreActive = $derived(!items.some((item) => isActive(item.href)));
  // Where you are: ink words under a line on the bar's own edge. The filled ink block is the page's main button, never this.
  const itemClass = "relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-[0.6875rem] font-semibold text-muted-foreground no-underline hover:text-foreground data-active:text-foreground data-active:before:absolute data-active:before:inset-x-3 data-active:before:-top-1.5 data-active:before:h-0.5 data-active:before:bg-foreground";
</script>

<nav class="bg-background/95 fixed inset-x-0 bottom-0 z-30 border-t px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden" aria-label="Mobile primary navigation">
  <div class="mx-auto grid max-w-lg grid-cols-4 gap-1">
    {#each items as item (item.href)}
      <a href={item.href} class={itemClass} data-active={isActive(item.href)} aria-current={isActive(item.href) ? "page" : undefined}>
        <Icon name={item.icon} size={20} /><span>{item.label}</span>
      </a>
    {/each}
    <button type="button" class={itemClass} data-active={moreActive} aria-expanded={sidebar.openMobile} onclick={() => { window.scrollTo({ top: 0 }); sidebar.setOpenMobile(true); }}>
      <Icon name="menu" size={20} /><span>Lainnya</span>
    </button>
  </div>
</nav>
