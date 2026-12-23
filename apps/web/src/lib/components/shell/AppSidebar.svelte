<script lang="ts" module>
  export type NavItem = { label: string; href: string; icon: string; badge?: number };
  export type NavGroup = { key: string; heading: string; items: NavItem[] };
</script>

<script lang="ts">
  import Wordmark from "./Wordmark.svelte";
  import BrandMark from "./BrandMark.svelte";
  import * as Sidebar from "$lib/components/ui/sidebar/index.js";
  import Icon from "$lib/components/Icon.svelte";
  import AccountMenu from "./AccountMenu.svelte";
  import WorkspaceSwitcher from "./WorkspaceSwitcher.svelte";
  import { untrack } from "svelte";

  let {
    groups,
    isActive,
    pathname,
    workspace,
    workspaces,
    user,
    onShortcutHelp,
  }: {
    groups: NavGroup[];
    isActive: (href: string) => boolean;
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
    {/if}
  </Sidebar.Header>

  <Sidebar.Content id="sidebar-menu">
      {#each groups as group (group.key)}
        <Sidebar.Group>
          {#if group.heading}<Sidebar.GroupLabel>{group.heading}</Sidebar.GroupLabel>{/if}
          <Sidebar.Menu>
            {#each group.items as item (item.href)}
              <Sidebar.MenuItem>
                <Sidebar.MenuButton isActive={isActive(item.href)} tooltipContent={item.label}>
                  {#snippet child({ props })}
                    <a href={item.href} {...props} aria-current={isActive(item.href) ? "page" : undefined}>
                      <Icon name={item.icon} />
                      <span>{item.label}</span>
                    </a>
                  {/snippet}
                </Sidebar.MenuButton>
                {#if item.badge}<Sidebar.MenuBadge aria-label={`${item.badge} baru`}>{item.badge > 99 ? "99+" : item.badge}</Sidebar.MenuBadge>{/if}
              </Sidebar.MenuItem>
            {/each}
          </Sidebar.Menu>
        </Sidebar.Group>
      {/each}
  </Sidebar.Content>

  <Sidebar.Footer>
    <Sidebar.Menu>
      <Sidebar.MenuItem>
        <!-- Quiet here: the ink button is the page's own main action. -->
        <Sidebar.MenuButton tooltipContent="Buat konten" class="bg-background border-border border">
          {#snippet child({ props })}
            <a href="/content/new" {...props} aria-current={pathname === "/content/new" ? "page" : undefined}>
              <Icon name="plus" />
              <span>Buat konten</span>
            </a>
          {/snippet}
        </Sidebar.MenuButton>
      </Sidebar.MenuItem>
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
