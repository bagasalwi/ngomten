<script lang="ts">
  import Icon from "./Icon.svelte";
  import { GLOBAL_SHORTCUTS, QUICK_ACTIONS } from "$lib/shortcuts";

  let dialog: HTMLDialogElement;
  export function open() { if (!dialog?.open) dialog?.showModal(); }
  export function close() { dialog?.close(); }
</script>

<!-- Native dialog: focus is trapped and Escape closes it. -->
<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} class="shortcut-help" aria-labelledby="shortcut-help-title" on:click={(event) => { if (event.target === dialog) close(); }}>
  <div class="shortcut-help__body">
    <header>
      <h2 id="shortcut-help-title">Pintasan keyboard</h2>
      <button type="button" class="shortcut-help__close" on:click={close} aria-label="Tutup"><Icon name="close" size={18} /></button>
    </header>
    <section aria-labelledby="shortcut-help-global">
      <h3 id="shortcut-help-global">Di mana saja</h3>
      <dl>
        {#each GLOBAL_SHORTCUTS as item}
          <div><dt>{item.label}</dt><dd>{#each item.keys as key, index}{#if index > 0}<span class="then">lalu</span>{/if}<kbd class="ui-kbd">{key}</kbd>{/each}</dd></div>
        {/each}
      </dl>
    </section>
    <section aria-labelledby="shortcut-help-quick">
      <h3 id="shortcut-help-quick">Di Dashboard dan Konten</h3>
      <dl>
        {#each QUICK_ACTIONS as action}
          <div><dt>{action.label}</dt><dd><kbd class="ui-kbd">{action.key.toUpperCase()}</kbd></dd></div>
        {/each}
      </dl>
    </section>
    <p>Pintasan tidak aktif saat sedang mengetik di kolom isian.</p>
  </div>
</dialog>

<style>
  /* Tailwind preflight zeroes dialog margins; restore centring. */
  .shortcut-help { margin: auto; inset: 0; width: min(28rem, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem); padding: 0; border: 1px solid var(--dashboard-line); border-radius: 1rem; background: var(--dashboard-surface); color: var(--dashboard-ink); box-shadow: 0 24px 48px rgba(24, 23, 21, .18); }
  .shortcut-help::backdrop { background: rgba(24, 23, 21, .42); }
  .shortcut-help__body { display: grid; gap: 1.25rem; padding: 1.25rem; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
  h2 { margin: 0; font-size: 1.125rem; font-weight: 750; }
  h3 { margin: 0 0 .5rem; color: var(--dashboard-muted); font-size: .8125rem; font-weight: 700; }
  dl { display: grid; margin: 0; }
  dl > div { display: flex; align-items: center; justify-content: space-between; gap: 1rem; min-height: 2.5rem; border-bottom: 1px solid var(--dashboard-line); }
  dl > div:last-child { border-bottom: 0; }
  dt { font-size: .875rem; }
  dd { display: flex; align-items: center; gap: .375rem; margin: 0; }
  .then { color: var(--dashboard-muted); font-size: .75rem; }
  p { margin: 0; color: var(--dashboard-muted); font-size: .8125rem; }
  .shortcut-help__close { display: grid; width: 2.75rem; height: 2.75rem; place-items: center; border: 0; border-radius: .625rem; background: transparent; color: var(--dashboard-ink-soft); cursor: pointer; }
  .shortcut-help__close:hover { background: var(--dashboard-surface-alt); }
  .shortcut-help__close:focus-visible { outline: 2px solid var(--dashboard-focus); outline-offset: 2px; }
</style>
