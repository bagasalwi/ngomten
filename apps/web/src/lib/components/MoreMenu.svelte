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

<!-- Tabler dropdown painted by CSS; Svelte owns the open state (no Bootstrap JS). -->
<!-- svelte-ignore a11y-no-static-element-interactions -->
<div class="dropdown more-menu" class:dropup={direction === "up"} bind:this={root} on:keydown={onKeydown}>
  <button
    bind:this={trigger}
    type="button"
    class="btn btn-outline-secondary more-menu__trigger"
    class:active={open}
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
    <div id={menuId} class="dropdown-menu show" class:dropdown-menu-end={align === "end"} role="menu" tabindex="-1" on:click={() => close()}>
      <slot {close} />
    </div>
  {/if}
</div>

<style>
  .more-menu { display: inline-flex; }
  .more-menu__trigger { min-width: 2.75rem; min-height: 2.75rem; padding-inline: .5rem; gap: .4rem; }
  /* Bootstrap positions .dropdown-menu with JS; place it with CSS instead. */
  .more-menu .dropdown-menu { position: absolute; top: calc(100% + .35rem); min-width: 15rem; max-width: min(20rem, calc(100vw - 2rem)); }
  .more-menu.dropup .dropdown-menu { top: auto; bottom: calc(100% + .35rem); }
  /* Bootstrap aligns .dropdown-menu-end only through Popper ([data-bs-popper]); without its JS, anchor the edge here. */
  .more-menu .dropdown-menu { left: 0; right: auto; }
  .more-menu .dropdown-menu.dropdown-menu-end { left: auto; right: 0; }
  .more-menu :global([role="menuitem"]) { display: flex; align-items: center; gap: .6rem; width: 100%; min-height: 2.75rem; padding: .5rem .75rem; border: 0; background: transparent; color: var(--tblr-body-color); font-size: .8125rem; font-weight: 600; text-align: left; text-decoration: none; cursor: pointer; }
  .more-menu :global([role="menuitem"]:hover), .more-menu :global([role="menuitem"]:focus-visible) { background: var(--tblr-bg-surface-secondary); outline: none; }
  .more-menu :global([role="menuitem"][disabled]) { opacity: .5; cursor: not-allowed; }
  .more-menu :global([role="menuitem"] small) { margin-left: auto; color: var(--tblr-secondary-color); font-size: .75rem; font-weight: 500; }
  .more-menu :global(hr) { margin: .25rem 0; opacity: 1; border-top: 1px solid var(--tblr-border-color); }
</style>
