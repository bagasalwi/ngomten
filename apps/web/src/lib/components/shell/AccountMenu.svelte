<script lang="ts">
  import * as Sidebar from "$lib/components/ui/sidebar/index.js";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import * as Avatar from "$lib/components/ui/avatar/index.js";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import Icon from "$lib/components/Icon.svelte";
  import ThemeIcon from "./ThemeIcon.svelte";
  import ThemeRadio from "./ThemeRadio.svelte";
  import { page } from "$app/state";

  /**
   * The signed-in person: Tema, Akun, Notifikasi, Aplikasi Android, Keluar. The sidebar's footer shows the name; the
   * phone's top bar (`bar`) only the initials, and leaves out the keyboard shortcuts.
   */
  let { user, bar = false, onShortcutHelp }: {
    user: { username?: string; name?: string | null };
    bar?: boolean;
    onShortcutHelp?: () => void;
  } = $props();

  const sidebar = Sidebar.useSidebar();
  const initials = $derived(user.username ? user.username.slice(0, 2).toUpperCase() : "MS");

  /** Keluar is a POST (a link could be triggered from another site). */
  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    window.location.href = "/login";
  }
</script>

{#snippet face()}
  <Avatar.Root class="size-8 rounded-lg">
    <Avatar.Fallback class="text-foreground rounded-lg text-xs font-medium">{initials}</Avatar.Fallback>
  </Avatar.Root>
{/snippet}

<DropdownMenu.Root>
  {#if bar}
    <DropdownMenu.Trigger class={buttonVariants({ variant: "ghost", class: "size-11 shrink-0 p-0" })} aria-label={`Akun @${user.username}`} data-testid="phone-account">
      {@render face()}
    </DropdownMenu.Trigger>
  {:else}
    <DropdownMenu.Trigger>
      {#snippet child({ props })}
        <Sidebar.MenuButton {...props} size="lg" class="data-open:bg-sidebar-accent data-open:text-sidebar-accent-foreground" aria-label={`Akun @${user.username}`}>
          {@render face()}
          <div class="grid flex-1 text-left text-sm leading-tight">
            <span class="truncate font-medium">{user.name || user.username}</span>
            <span class="text-muted-foreground truncate text-xs">@{user.username}</span>
          </div>
          <Icon name="selector" class="ml-auto" />
        </Sidebar.MenuButton>
      {/snippet}
    </DropdownMenu.Trigger>
  {/if}
  <DropdownMenu.Content class="min-w-56 rounded-lg" align="end" side={bar || sidebar.isMobile ? "bottom" : "right"} sideOffset={4}>
    <DropdownMenu.Label class="text-muted-foreground text-xs font-normal">Masuk sebagai @{user.username}</DropdownMenu.Label>
    <DropdownMenu.Separator />
    <DropdownMenu.Sub>
      <DropdownMenu.SubTrigger><ThemeIcon />Tema</DropdownMenu.SubTrigger>
      <DropdownMenu.SubContent class="min-w-36"><ThemeRadio /></DropdownMenu.SubContent>
    </DropdownMenu.Sub>
    <DropdownMenu.Item>
      {#snippet child({ props })}
        <a href="/akun" {...props} data-testid="menu-account"><Icon name="user" />Akun</a>
      {/snippet}
    </DropdownMenu.Item>
    {#if page.data?.pushNotifications}
      <DropdownMenu.Item>
        {#snippet child({ props })}
          <a href="/notifications" {...props}><Icon name="bell" />Notifikasi</a>
        {/snippet}
      </DropdownMenu.Item>
    {/if}
    {#if page.data?.androidApp || page.data?.isAppAdmin}
      <DropdownMenu.Item>
        {#snippet child({ props })}
          <a href="/aplikasi" {...props}><Icon name="smartphone" />Aplikasi Android</a>
        {/snippet}
      </DropdownMenu.Item>
    {/if}
    {#if !bar && onShortcutHelp}
      <DropdownMenu.Item onSelect={() => { sidebar.setOpenMobile(false); onShortcutHelp(); }}><Icon name="zap" />Pintasan keyboard</DropdownMenu.Item>
    {/if}
    <DropdownMenu.Separator />
    <DropdownMenu.Item onSelect={signOut} data-testid="menu-sign-out"><Icon name="log-out" />Keluar</DropdownMenu.Item>
  </DropdownMenu.Content>
</DropdownMenu.Root>
