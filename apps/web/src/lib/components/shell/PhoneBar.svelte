<script lang="ts">
  import BrandMark from "./BrandMark.svelte";
  import Wordmark from "./Wordmark.svelte";
  import WorkspaceSwitcher from "./WorkspaceSwitcher.svelte";
  import AccountMenu from "./AccountMenu.svelte";

  /**
   * Phones: where you are (the workspace, tap to switch) and who you are. The pages, "Buat" and the
   * rest of the menu are in the bottom bar, so nothing is offered twice.
   */
  let { workspace, workspaces, pathname, user }: {
    workspace: { id: string; name: string } | null;
    workspaces: Array<{ id: string; name: string; role: string }>;
    pathname: string;
    user: { username?: string; name?: string | null } | null | undefined;
  } = $props();
</script>

<header class="bg-background/95 sticky top-0 z-30 flex h-14 items-center gap-1 border-b px-2 backdrop-blur md:hidden" data-testid="phone-bar">
  {#if workspace}
    <a href="/dashboard" class="grid size-11 shrink-0 place-items-center" aria-label="Ngomten dashboard"><BrandMark class="size-7" /></a>
    <WorkspaceSwitcher bar active={workspace} options={workspaces} {pathname} />
  {:else}
    <a href="/dashboard" class="text-foreground flex h-11 items-center px-2 no-underline" aria-label="Ngomten dashboard"><Wordmark class="text-lg" /></a>
  {/if}
  {#if user}<span class="ms-auto flex"><AccountMenu {user} bar /></span>{/if}
</header>
