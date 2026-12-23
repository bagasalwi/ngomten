<script lang="ts">
  import type { Snippet } from "svelte";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { groupChromeItems, type EditorChromeItem } from "$lib/editor-layout";
  import Icon from "./Icon.svelte";

  /**
   * The content page's header when no editor is open (no output yet): the same back button, title
   * line and "⋯" as the studio header (StudioShell), so the page looks the same either way.
   */
  let { title, subtitle = "", backHref = "/content", items = [], status }: {
    title: string;
    subtitle?: string;
    backHref?: string;
    items?: EditorChromeItem[];
    status?: Snippet;
  } = $props();
</script>

<header class="content-header">
  <a href={backHref} class="{buttonVariants({ variant: "outline", size: "icon" })} content-header__back" aria-label="Kembali ke daftar konten" title="Kembali ke daftar konten"><Icon name="arrow-left" size={18} /></a>
  <div class="content-header__title">
    <h1 {title}>{title}</h1>
    {#if status || subtitle}
      <p>{#if status}<span class="shrink-0">{@render status()}</span>{/if}{#if status && subtitle}<span aria-hidden="true">·</span>{/if}{#if subtitle}<span class="truncate">{subtitle}</span>{/if}</p>
    {/if}
  </div>
  {#if items.length}
    <DropdownMenu.Root>
      <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", size: "icon", class: "content-header__menu" })} aria-label="Opsi lain">
        <Icon name="more" size={18} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" class="min-w-60">
        {#each groupChromeItems(items) as group, index (group.label)}
          {#if index}<DropdownMenu.Separator />{/if}
          <DropdownMenu.Group>
            {#if group.label}<DropdownMenu.GroupHeading>{group.label}</DropdownMenu.GroupHeading>{/if}
            {#each group.items as item (item.label)}
              <DropdownMenu.Item onSelect={() => item.onSelect?.()} disabled={item.disabled} data-testid={item.testid}><Icon name={item.icon} />{item.label}</DropdownMenu.Item>
            {/each}
          </DropdownMenu.Group>
        {/each}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  {/if}
</header>

<style>
  .content-header { --header-button: 2.25rem; display: flex; min-width: 0; align-items: center; gap: .75rem; padding: .25rem 0 .75rem; border-bottom: 1px solid var(--border); }
  .content-header__back { flex-shrink: 0; width: var(--header-button); height: var(--header-button); border-radius: .625rem; }
  .content-header__title { display: grid; min-width: 0; flex: 1; }
  .content-header__title h1 { margin: 0; overflow: hidden; font-size: 1.125rem; font-weight: 700; line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
  .content-header__title p { display: flex; min-width: 0; align-items: center; gap: .35rem; margin: 0; color: var(--muted-foreground); font-size: .75rem; }
  .content-header :global(.content-header__menu) { width: var(--header-button); height: var(--header-button); border-radius: .625rem; }
  @media (max-width: 767px) {
    .content-header { --header-button: 2.75rem; gap: .5rem; }
    .content-header__title h1 { font-size: 1rem; }
  }
</style>
