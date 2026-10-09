<script lang="ts">
  import { onMount } from "svelte";
  import Icon from "./Icon.svelte";

  /** Accessible name for the trigger, e.g. "Opsi lain untuk content". */
  export let label = "Opsi lain";
  export let align: "start" | "end" = "end";
  export let direction: "down" | "up" = "down";

  let open = false;
  let root: HTMLDivElement;
  let trigger: HTMLButtonElement;
  const menuId = `more-menu-${Math.random().toString(36).slice(2, 8)}`;

  function close(returnFocus = false) {
    open = false;
    if (returnFocus) trigger?.focus();
  }

  function onKeydown(event: KeyboardEvent) {
    if (!open) return;
    if (event.key === "Escape") { event.preventDefault(); close(true); return; }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = Array.from(root.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])'));
    if (!items.length) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "ArrowDown" ? (index + 1) % items.length : (index - 1 + items.length) % items.length;
    items[next].focus();
  }

  onMount(() => {
    const onPointer = (event: PointerEvent) => { if (open && !root.contains(event.target as Node)) close(); };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  });
</script>

<!-- svelte-ignore a11y-no-static-element-interactions -->
<div class="more-menu" bind:this={root} on:keydown={onKeydown}>
  <button
    bind:this={trigger}
    type="button"
    class="more-menu__trigger"
    aria-label={label}
    aria-haspopup="menu"
    aria-expanded={open}
    aria-controls={menuId}
    on:click={() => (open = !open)}
  >
    <slot name="trigger"><Icon name="more" size={18} /></slot>
  </button>
  {#if open}
    <!-- svelte-ignore a11y-click-events-have-key-events -->
    <div id={menuId} class="more-menu__list more-menu__list--{align} more-menu__list--{direction}" role="menu" tabindex="-1" on:click={() => close()}>
      <slot {close} />
    </div>
  {/if}
</div>

<style>
  .more-menu { position: relative; display: inline-flex; }
  .more-menu__trigger {
    display: inline-flex; align-items: center; justify-content: center; gap: .4rem;
    min-width: 2.75rem; min-height: 2.75rem; padding-inline: .5rem;
    border: 1px solid var(--dashboard-line); border-radius: .75rem;
    background: var(--dashboard-surface); color: var(--dashboard-ink);
    font-size: .8125rem; font-weight: 650;
    transition: background-color 160ms var(--ease-out, ease), border-color 160ms var(--ease-out, ease);
  }
  .more-menu__trigger:hover, .more-menu__trigger[aria-expanded="true"] { border-color: var(--dashboard-line-strong); background: var(--dashboard-surface-alt); }
  .more-menu__trigger:focus-visible { outline: 2px solid var(--dashboard-focus); outline-offset: 2px; }
  .more-menu__list {
    position: absolute; z-index: 40; min-width: 15rem; max-width: min(20rem, calc(100vw - 2rem));
    display: grid; gap: 1px; padding: .35rem;
    border: 1px solid var(--dashboard-line); border-radius: .85rem;
    background: var(--dashboard-surface); box-shadow: 0 18px 40px rgba(35, 28, 20, .16);
    animation: menu-in 160ms cubic-bezier(.16, 1, .3, 1);
  }
  .more-menu__list--down { top: calc(100% + .4rem); }
  .more-menu__list--up { bottom: calc(100% + .4rem); }
  .more-menu__list--end { right: 0; }
  .more-menu__list--start { left: 0; }
  .more-menu__list :global([role="menuitem"]) {
    display: flex; align-items: center; gap: .6rem; width: 100%; min-height: 2.75rem;
    padding: .5rem .7rem; border-radius: .55rem; text-align: left;
    color: var(--dashboard-ink); font-size: .8125rem; font-weight: 600; text-decoration: none;
  }
  .more-menu__list :global([role="menuitem"]:hover), .more-menu__list :global([role="menuitem"]:focus-visible) { background: var(--dashboard-surface-alt); outline: none; }
  .more-menu__list :global([role="menuitem"][disabled]) { opacity: .5; cursor: not-allowed; }
  .more-menu__list :global([role="menuitem"] small) { margin-left: auto; color: var(--dashboard-muted); font-size: .75rem; font-weight: 500; }
  .more-menu__list :global(hr) { margin: .25rem .4rem; border: 0; border-top: 1px solid var(--dashboard-line); }
  @keyframes menu-in { from { opacity: 0; transform: translateY(-4px) scale(.98); } }
  @media (prefers-reduced-motion: reduce) { .more-menu__list { animation: none; } }
</style>
