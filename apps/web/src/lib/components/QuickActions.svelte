<script lang="ts">
  import Icon from "./Icon.svelte";
  import { QUICK_ACTIONS } from "$lib/shortcuts";

  /** "full" shows hints (dashboard); "compact" is one scrollable row (content list). */
  export let variant: "full" | "compact" = "full";
  export let label = "Pintasan";
</script>

{#if variant === "full"}
  <nav class="row row-cards g-2" aria-label={label}>
    {#each QUICK_ACTIONS as action (action.id)}
      <div class="col-6 col-md-4 col-xl-3">
        <a class="card card-sm card-link h-100" href={action.href} aria-keyshortcuts={action.key.toUpperCase()}>
          <div class="card-body d-flex align-items-center gap-3 py-3">
            <span class="text-secondary" aria-hidden="true"><Icon name={action.icon} size={20} /></span>
            <span class="flex-fill min-w-0">
              <strong class="d-block text-truncate">{action.label}</strong>
              <small class="d-none d-md-block text-secondary text-truncate">{action.hint}</small>
            </span>
            <kbd class="quick-key" aria-hidden="true">{action.key.toUpperCase()}</kbd>
          </div>
        </a>
      </div>
    {/each}
  </nav>
{:else}
  <nav class="btn-list flex-nowrap overflow-auto quick-strip" aria-label={label}>
    {#each QUICK_ACTIONS as action (action.id)}
      <a class="btn btn-outline-secondary flex-shrink-0" href={action.href} aria-keyshortcuts={action.key.toUpperCase()}>
        <Icon name={action.icon} size={16} class="me-1" />{action.label}<kbd class="quick-key ms-2" aria-hidden="true">{action.key.toUpperCase()}</kbd>
      </a>
    {/each}
  </nav>
{/if}

<style>
  .min-w-0 { min-width: 0; }
  .quick-strip { scrollbar-width: none; }
  .quick-strip::-webkit-scrollbar { display: none; }
  .quick-key { display: inline-grid; min-width: 1.5rem; height: 1.5rem; place-items: center; padding: 0 .375rem; border: 1px solid var(--tblr-border-color-active); border-bottom-width: 2px; border-radius: .375rem; background: var(--tblr-bg-surface-secondary); color: var(--tblr-secondary-color); font-family: inherit; font-size: .6875rem; font-weight: 700; line-height: 1; }
  /* Phones and touch screens have no keyboard: drop the key hints. */
  @media (max-width: 575.98px), (hover: none) { .quick-key { display: none; } }
</style>
