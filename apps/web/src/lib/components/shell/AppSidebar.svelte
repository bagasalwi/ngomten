<script lang="ts">
  import Wordmark from "./Wordmark.svelte";
  import BrandMark from "./BrandMark.svelte";
  import * as Sidebar from "$lib/components/ui/sidebar/index.js";
  import Icon from "$lib/components/Icon.svelte";
  import AccountMenu from "./AccountMenu.svelte";
  import WorkspaceSwitcher from "./WorkspaceSwitcher.svelte";
  import type { NavLink } from "$lib/navigation";
  import { untrack } from "svelte";

  let {
    groups,
    active,
    pathname,
    workspace,
    workspaces,
    user,
    onShortcutHelp,
  }: {
    /** $lib/navigation: the pages of every day, then Pengaturan workspace and Admin aplikasi. */
    groups: NavLink[][];
    /** The link of the open page ("" when it is not in the menu). */
    active: string;
    pathname: string;
    workspace: { id: string; name: string } | null;
    workspaces: Array<{ id: string; name: string; role: string }>;
    user: { username?: string; name?: string | null } | null | undefined;
    onShortcutHelp: () => void;
  } = $props();

  const sidebar = Sidebar.useSidebar();

  // The phone sheet closes on every navigation.
  $effect(() => {
    pathname;
    untrack(() => sidebar.setOpenMobile(false));
  });
</script>

<Sidebar.Root collapsible="icon">
  <!-- One landmark for the whole sidebar (brand, workspace, menu, account), so nothing sits outside a region. -->
  <nav aria-label="Navigasi utama" class="contents">
  <Sidebar.Header>
    <Sidebar.Menu>
      <Sidebar.MenuItem>
        <Sidebar.MenuButton size="lg" tooltipContent="Ngomten">
          {#snippet child({ props })}
            <a href="/dashboard" {...props} aria-label="Ngomten dashboard">
              <!-- Folded to icons, the sidebar keeps the mark alone. -->
              <span class="hidden size-8 items-center justify-center group-data-[collapsible=icon]:flex"><BrandMark class="size-7" /></span>
              <Wordmark class="px-1 text-xl group-data-[collapsible=icon]:hidden" />
            </a>
          {/snippet}
        </Sidebar.MenuButton>
      </Sidebar.MenuItem>
    </Sidebar.Menu>
    {#if workspace}
      <WorkspaceSwitcher active={workspace} options={workspaces} {pathname} />
      <!-- Quiet here: the ink button is the page's own main action. On a phone "Buat" is in the bottom bar. -->
      {#if !sidebar.isMobile}
        <Sidebar.Menu>
          <Sidebar.MenuItem>
            <Sidebar.MenuButton tooltipContent="Buat konten" class="bg-background border-border border">
              {#snippet child({ props })}
                <a href="/content/new" {...props} aria-current={pathname === "/content/new" ? "page" : undefined}>
                  <Icon name="plus" />
                  <span>Buat konten</span>
                </a>
              {/snippet}
            </Sidebar.MenuButton>
          </Sidebar.MenuItem>
        </Sidebar.Menu>
      {/if}
    {/if}
  </Sidebar.Header>

  <Sidebar.Content id="sidebar-menu">
      {#each groups as links, index (index)}
        {#if index}<Sidebar.Separator />{/if}
        <Sidebar.Group>
          <Sidebar.Menu>
            {#each links as link (link.href)}
              <Sidebar.MenuItem>
                <Sidebar.MenuButton isActive={active === link.href} tooltipContent={link.label}>
                  {#snippet child({ props })}
                    <a href={link.href} {...props} aria-current={active === link.href ? (pathname === link.href ? "page" : "true") : undefined}>
                      <Icon name={link.icon} />
                      <span>{link.label}</span>
                      {#if link.area}<Icon name="chevron-right" class="text-muted-foreground ms-auto group-data-[collapsible=icon]:hidden" />{/if}
                    </a>
                  {/snippet}
                </Sidebar.MenuButton>
              </Sidebar.MenuItem>
            {/each}
          </Sidebar.Menu>
        </Sidebar.Group>
      {/each}
  </Sidebar.Content>

  <Sidebar.Footer>
    <Sidebar.Menu>
      {#if !sidebar.isMobile}
        <Sidebar.MenuItem>
          <Sidebar.MenuButton tooltipContent="Buka sidebar" onclick={() => sidebar.toggle()} aria-label={sidebar.open ? "Ciutkan sidebar" : "Buka sidebar"}>
            <Icon name="panel-left" />
            <span>Ciutkan sidebar</span>
          </Sidebar.MenuButton>
        </Sidebar.MenuItem>
      {/if}
      <Sidebar.MenuItem>
        {#if user}
          <AccountMenu {user} {onShortcutHelp} />
        {:else}
          <Sidebar.MenuButton tooltipContent="Masuk">
            {#snippet child({ props })}
              <a href="/login" {...props}><Icon name="user" /><span>Masuk</span></a>
            {/snippet}
          </Sidebar.MenuButton>
        {/if}
      </Sidebar.MenuItem>
    </Sidebar.Menu>
  </Sidebar.Footer>
  </nav>
  <Sidebar.Rail />
</Sidebar.Root>
