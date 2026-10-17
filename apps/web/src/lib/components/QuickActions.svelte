<script lang="ts">
  import Icon from "./Icon.svelte";
  import { Kbd } from "$lib/components/ui/kbd/index.js";
  import { QUICK_ACTIONS } from "$lib/shortcuts";

  let {
    variant = "full",
    label = "Pintasan",
    exclude = [],
    easy = false,
  }: {
    /** "full" shows hints (dashboard); "compact" is one scrollable row (content list). */
    variant?: "full" | "compact";
    label?: string;
    /** Action ids to leave out (their keyboard shortcut still works). */
    exclude?: string[];
    /** Easy mode: "Dari link" and "Unggah media" open the easy create page, which takes both. */
    easy?: boolean;
  } = $props();

  const actions = $derived(QUICK_ACTIONS.filter((action) => !exclude.includes(action.id))
    .map((action) => (easy && (action.id === "link" || action.id === "upload") ? { ...action, href: "/content/new?mode=easy" } : action)));
</script>

{#if variant === "full"}
  <nav class="grid grid-cols-2 gap-2 md:grid-cols-3" aria-label={label}>
    {#each actions as action (action.id)}
      <a class="bg-card hover:bg-accent focus-visible:ring-ring/50 flex min-w-0 items-center gap-3 rounded-xl border p-4 text-card-foreground no-underline transition-colors outline-none focus-visible:ring-[3px]" href={action.href} aria-keyshortcuts={action.key.toUpperCase()}>
        <span class="text-muted-foreground" aria-hidden="true"><Icon name={action.icon} size={20} /></span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-medium">{action.label}</span>
          <span class="text-muted-foreground hidden truncate text-xs md:block">{action.hint}</span>
        </span>
        <Kbd class="max-sm:hidden pointer-coarse:hidden" aria-hidden="true">{action.key.toUpperCase()}</Kbd>
      </a>
    {/each}
  </nav>
{:else}
  <!-- One quiet toolbar row; scrolls sideways on phones with a fade at the edge. -->
  <nav class="bg-card no-scrollbar flex items-center gap-1 overflow-x-auto rounded-lg border p-1 max-sm:mask-r-from-85%" aria-label={label}>
    <span class="text-muted-foreground shrink-0 px-2 text-xs font-medium whitespace-nowrap">{label}</span>
    {#each actions as action (action.id)}
      <a class="hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-foreground no-underline outline-none focus-visible:ring-[3px]" href={action.href} aria-keyshortcuts={action.key.toUpperCase()}>
        <Icon name={action.icon} size={15} />{action.label}<Kbd class="max-sm:hidden pointer-coarse:hidden" aria-hidden="true">{action.key.toUpperCase()}</Kbd>
      </a>
    {/each}
  </nav>
{/if}
