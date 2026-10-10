<script lang="ts">
  import Icon from "./Icon.svelte";
  import { QUICK_ACTIONS } from "$lib/shortcuts";

  /** "full" shows hints (dashboard); "compact" is one scrollable row (content list). */
  export let variant: "full" | "compact" = "full";
  export let label = "Pintasan";
</script>

<nav class="quick-actions" data-variant={variant} aria-label={label}>
  {#each QUICK_ACTIONS as action (action.id)}
    <a class="quick-action" href={action.href} aria-keyshortcuts={action.key.toUpperCase()}>
      <span class="quick-action__icon" aria-hidden="true"><Icon name={action.icon} size={17} /></span>
      <span class="quick-action__copy">
        <strong>{action.label}</strong>
        {#if variant === "full"}<small>{action.hint}</small>{/if}
      </span>
      <kbd class="ui-kbd" aria-hidden="true">{action.key.toUpperCase()}</kbd>
    </a>
  {/each}
</nav>

<style>
  /* Separate tiles, so an uneven count never leaves an empty filled cell. */
  .quick-actions { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr)); gap: .5rem; }
  .quick-action {
    display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: .75rem;
    min-height: 3.75rem; padding: .75rem 1rem; border: 1px solid var(--dashboard-line); border-radius: .75rem; background: var(--dashboard-surface); color: var(--dashboard-ink); text-decoration: none;
    transition: background-color 160ms var(--ease-out, ease);
  }
  .quick-action:hover { background: var(--dashboard-surface-alt); }
  .quick-action:hover .quick-action__icon { color: var(--dashboard-accent); }
  .quick-action:focus-visible { position: relative; z-index: 1; outline: 2px solid var(--dashboard-focus); outline-offset: -2px; }
  .quick-action__icon { display: grid; place-items: center; color: var(--dashboard-ink-soft); transition: color 160ms var(--ease-out, ease); }
  .quick-action__copy { display: grid; min-width: 0; gap: .125rem; }
  .quick-action strong { font-size: .875rem; font-weight: 700; line-height: 1.25; }
  .quick-action small { overflow: hidden; color: var(--dashboard-muted); font-size: .75rem; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }

  /* Compact: one row that scrolls sideways on narrow screens instead of wrapping. */
  .quick-actions[data-variant="compact"] { display: flex; gap: .5rem; overflow-x: auto; scrollbar-width: none; }
  .quick-actions[data-variant="compact"]::-webkit-scrollbar { display: none; }
  .quick-actions[data-variant="compact"] .quick-action { flex: 0 0 auto; min-height: 2.75rem; padding: .5rem .625rem .5rem .75rem; gap: .5rem; border: 1px solid var(--dashboard-line); border-radius: .625rem; }
  .quick-actions[data-variant="compact"] strong { font-size: .8125rem; white-space: nowrap; }

  @media (max-width: 520px) {
    /* Two short tiles per row: hints and key hints add nothing on a phone. */
    .quick-actions[data-variant="full"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .quick-actions[data-variant="full"] small { display: none; }
    .quick-action { gap: .5rem; min-height: 3.25rem; padding: .625rem .75rem; }
    /* Phones have no keyboard: drop the key hints. */
    .ui-kbd { display: none; }
  }
  @media (hover: none) { .ui-kbd { display: none; } }
  @media (prefers-reduced-motion: reduce) { .quick-action, .quick-action__icon { transition: none; } }
</style>
