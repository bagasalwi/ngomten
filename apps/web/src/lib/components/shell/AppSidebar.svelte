<script lang="ts" module>
  export type NavItem = { label: string; href: string; icon: string; badge?: number };
  export type NavGroup = { key: string; heading: string; items: NavItem[] };
</script>

<script lang="ts">
  import Wordmark from "./Wordmark.svelte";
  import * as Sidebar from "$lib/components/ui/sidebar/index.js";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import * as Avatar from "$lib/components/ui/avatar/index.js";
  import Icon from "$lib/components/Icon.svelte";
  import ThemeIcon from "./ThemeIcon.svelte";
  import ThemeRadio from "./ThemeRadio.svelte";
  import WorkspaceSwitcher from "./WorkspaceSwitcher.svelte";
  import { untrack } from "svelte";
  import { page } from "$app/state";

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
  const initials = $derived(user?.username ? user.username.slice(0, 2).toUpperCase() : "MS");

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
        <Sidebar.MenuButton size="lg" tooltipContent="Mokusocial">
          {#snippet child({ props })}
            <a href="/dashboard" {...props} aria-label="Mokusocial dashboard">
              <!-- Folded to icons, the sidebar keeps the serif "M" of the wordmark. -->
              <span class="font-serif hidden size-8 items-center justify-center text-xl font-semibold italic group-data-[collapsible=icon]:flex" aria-hidden="true">M</span>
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
        <Sidebar.MenuButton tooltipContent="Buat konten" class="bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground active:bg-primary/90 active:text-primary-foreground">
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
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              {#snippet child({ props })}
                <Sidebar.MenuButton {...props} size="lg" class="data-open:bg-sidebar-accent data-open:text-sidebar-accent-foreground" aria-label={`Akun @${user.username}`}>
                  <Avatar.Root class="size-8 rounded-lg">
                    <Avatar.Fallback class="text-foreground rounded-lg text-xs font-medium">{initials}</Avatar.Fallback>
                  </Avatar.Root>
                  <div class="grid flex-1 text-left text-sm leading-tight">
                    <span class="truncate font-medium">{user.name || user.username}</span>
                    <span class="text-muted-foreground truncate text-xs">@{user.username}</span>
                  </div>
                  <Icon name="selector" class="ml-auto" />
                </Sidebar.MenuButton>
              {/snippet}
            </DropdownMenu.Trigger>
            <DropdownMenu.Content class="min-w-56 rounded-lg" align="end" side={sidebar.isMobile ? "bottom" : "right"} sideOffset={4}>
              <DropdownMenu.Label class="text-muted-foreground text-xs font-normal">Masuk sebagai @{user.username}</DropdownMenu.Label>
              <DropdownMenu.Separator />
              <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger><ThemeIcon />Tema</DropdownMenu.SubTrigger>
                <DropdownMenu.SubContent class="min-w-36"><ThemeRadio /></DropdownMenu.SubContent>
              </DropdownMenu.Sub>
              {#if page.data?.pushNotifications}
                <DropdownMenu.Item>
                  {#snippet child({ props })}
                    <a href="/notifications" {...props}><Icon name="bell" />Notifikasi</a>
                  {/snippet}
                </DropdownMenu.Item>
              {/if}
              <DropdownMenu.Item onSelect={() => { sidebar.setOpenMobile(false); onShortcutHelp(); }}><Icon name="zap" />Pintasan keyboard</DropdownMenu.Item>
              <DropdownMenu.Separator />
              <DropdownMenu.Item>
                {#snippet child({ props })}
                  <a href="/api/auth/logout" {...props}><Icon name="log-out" />Keluar</a>
                {/snippet}
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Root>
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
