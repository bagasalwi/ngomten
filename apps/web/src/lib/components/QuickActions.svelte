<script lang="ts">
  import Icon from "./Icon.svelte";
  import { QUICK_ACTIONS } from "$lib/shortcuts";

  /** "full" shows hints (dashboard); "compact" is one scrollable row (content list). */
  export let variant: "full" | "compact" = "full";
  export let label = "Pintasan";
  /** Action ids to leave out (their keyboard shortcut still works). */
  export let exclude: string[] = [];
  /** Easy mode: "Dari link" and "Unggah media" open the easy create page, which takes both. */
  export let easy = false;
  $: actions = QUICK_ACTIONS.filter((action) => !exclude.includes(action.id))
    .map((action) => (easy && (action.id === "link" || action.id === "upload") ? { ...action, href: "/content/new?mode=easy" } : action));
</script>

{#if variant === "full"}
  <nav class="row row-cards g-2" aria-label={label}>
    {#each actions as action (action.id)}
      <div class="col-6 col-md-4">
        <a class="card card-sm card-link h-full" href={action.href} aria-keyshortcuts={action.key.toUpperCase()}>
          <div class="card-body d-flex align-items-center gap-4 py-4">
            <span class="text-muted-foreground" aria-hidden="true"><Icon name={action.icon} size={20} /></span>
            <span class="flex-fill min-w-0">
              <strong class="d-block text-truncate">{action.label}</strong>
              <small class="d-none d-md-block text-muted-foreground text-truncate">{action.hint}</small>
            </span>
            <kbd class="quick-key" aria-hidden="true">{action.key.toUpperCase()}</kbd>
          </div>
        </a>
      </div>
    {/each}
  </nav>
{:else}
  <nav class="quick-strip" aria-label={label}>
    <span class="quick-strip__label">{label}</span>
    {#each actions as action (action.id)}
      <a class="btn btn-sm btn-ghost-secondary quick-strip__item" href={action.href} aria-keyshortcuts={action.key.toUpperCase()}>
        <Icon name={action.icon} size={15} />{action.label}<kbd class="quick-key quick-key--sm" aria-hidden="true">{action.key.toUpperCase()}</kbd>
      </a>
    {/each}
  </nav>
{/if}

<style>
  .min-w-0 { min-width: 0; }
  /* Compact strip: one quiet toolbar row, scrolls sideways on phones with a fade at the edge. */
  .quick-strip { display: flex; align-items: center; gap: .25rem; overflow-x: auto; padding: .25rem; border: 1px solid var(--tblr-border-color); border-radius: var(--tblr-border-radius-lg, .5rem); background: var(--tblr-bg-surface); scrollbar-width: none; }
  .quick-strip::-webkit-scrollbar { display: none; }
  .quick-strip__label { flex-shrink: 0; padding-inline: .5rem .25rem; color: var(--tblr-secondary-color); font-size: .75rem; font-weight: 600; white-space: nowrap; }
  .quick-strip__item { flex-shrink: 0; gap: .375rem; color: var(--tblr-body-color); font-weight: 600; }
  .quick-key.quick-key--sm { min-width: 1.25rem; height: 1.25rem; font-size: .6875rem; }
  @media (max-width: 575.98px) {
    .quick-strip { -webkit-mask-image: linear-gradient(90deg, #000 85%, transparent); mask-image: linear-gradient(90deg, #000 85%, transparent); }
  }
  .quick-key { display: inline-grid; min-width: 1.5rem; height: 1.5rem; place-items: center; padding: 0 .375rem; border: 1px solid var(--tblr-border-color-active); border-bottom-width: 2px; border-radius: .375rem; background: var(--tblr-bg-surface-secondary); color: var(--tblr-secondary-color); font-family: inherit; font-size: .6875rem; font-weight: 700; line-height: 1; }
  /* Phones and touch screens have no keyboard: drop the key hints. */
  @media (max-width: 575.98px), (hover: none) { .quick-key { display: none; } }
</style>
