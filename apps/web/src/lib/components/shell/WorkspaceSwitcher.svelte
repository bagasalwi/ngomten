<script lang="ts">
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import * as Sidebar from "$lib/components/ui/sidebar/index.js";
  import Icon from "$lib/components/Icon.svelte";
  import { buttonVariants } from "$lib/components/ui/button/index.js";

  type Option = { id: string; name: string; role: string };
  /** `bar`: the phone's top bar, the name alone. Otherwise the block at the top of the sidebar. */
  let { active, options, pathname, bar = false }: { active: { id: string; name: string }; options: Option[]; pathname: string; bar?: boolean } = $props();

  const sidebar = Sidebar.useSidebar();
  let switching = $state("");
  let error = $state("");

  /** Switch workspace: the API sets the cookie, then the page reloads in the new workspace. */
  async function switchTo(workspaceId: string) {
    if (workspaceId === active.id || switching) return;
    switching = workspaceId;
    error = "";
    try {
      const response = await fetch("/api/workspaces/active", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workspaceId }) });
      if (!response.ok) throw new Error("Workspace tidak bisa dibuka.");
      // A content page belongs to the old workspace; land on the list instead.
      if (/^\/content\/[^/]+$/.test(pathname) && pathname !== "/content/new") window.location.assign("/content");
      else window.location.reload();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Workspace tidak bisa dibuka.";
      switching = "";
    }
  }
</script>

{#snippet face()}
  <div class="bg-sidebar-primary text-sidebar-primary-foreground flex aspect-square size-8 items-center justify-center rounded-lg">
    <Icon name="workspace" />
  </div>
  <div class="grid flex-1 text-left text-sm leading-tight">
    <span class="truncate font-medium">{active.name}</span>
    <span class="text-muted-foreground truncate text-xs">Workspace</span>
  </div>
{/snippet}

{#snippet choices()}
  <DropdownMenu.Content class="min-w-56 rounded-lg" align="start" side={bar || sidebar.isMobile ? "bottom" : "right"} sideOffset={4}>
    <DropdownMenu.Label class="text-muted-foreground text-xs font-normal">Workspace</DropdownMenu.Label>
    <DropdownMenu.RadioGroup value={active.id}>
      {#each options as option (option.id)}
        <DropdownMenu.RadioItem value={option.id} disabled={Boolean(switching)} onSelect={() => switchTo(option.id)}>
          <span class="truncate">{option.name}</span>
          <span class="text-muted-foreground ml-auto pl-2 text-xs">{option.role === "admin" ? "Admin" : "Creator"}</span>
          {#if switching === option.id}<Icon name="loader" class="animate-spin" />{/if}
        </DropdownMenu.RadioItem>
      {/each}
    </DropdownMenu.RadioGroup>
    {#if error}<p class="text-destructive px-2 py-1.5 text-xs" role="alert">{error}</p>{/if}
  </DropdownMenu.Content>
{/snippet}

{#if bar}
  {#if options.length > 1}
    <DropdownMenu.Root>
      <DropdownMenu.Trigger class={buttonVariants({ variant: "ghost", class: "h-11 min-w-0 shrink gap-1 px-2 text-base font-semibold" })} aria-label={`Workspace: ${active.name}. Ganti workspace`} data-testid="phone-workspace">
        <span class="truncate">{active.name}</span><Icon name="selector" size={15} class="text-muted-foreground" />
      </DropdownMenu.Trigger>
      {@render choices()}
    </DropdownMenu.Root>
  {:else}
    <span class="min-w-0 truncate px-2 text-base font-semibold" data-testid="phone-workspace">{active.name}</span>
  {/if}
{:else}
  <Sidebar.Menu>
    <Sidebar.MenuItem>
      {#if options.length > 1}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            {#snippet child({ props })}
              <Sidebar.MenuButton {...props} size="lg" class="data-open:bg-sidebar-accent data-open:text-sidebar-accent-foreground" aria-label={`Workspace: ${active.name}. Ganti workspace`} title={`Workspace: ${active.name}`}>
                {@render face()}
                <Icon name="selector" class="ml-auto" />
              </Sidebar.MenuButton>
            {/snippet}
          </DropdownMenu.Trigger>
          {@render choices()}
        </DropdownMenu.Root>
      {:else}
        <div class="app-workspace-switcher__static flex h-12 items-center gap-2 rounded-md p-2 group-data-[collapsible=icon]:p-0!" title={`Workspace: ${active.name}`}>
          {@render face()}
        </div>
      {/if}
    </Sidebar.MenuItem>
  </Sidebar.Menu>
{/if}
